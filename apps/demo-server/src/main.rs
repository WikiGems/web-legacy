mod catalog;
mod chain;
mod sim;

use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Path, State,
    },
    http::StatusCode,
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use futures_util::{SinkExt, StreamExt};
use serde::Deserialize;
use tokio::sync::broadcast;
use tower_http::{
    cors::CorsLayer,
    services::{ServeDir, ServeFile},
};

use crate::sim::{DemoWorld, PlayerAction, TickBroadcast};

#[derive(Clone)]
struct AppState {
    world: Arc<Mutex<DemoWorld>>,
    tx: broadcast::Sender<String>,
}

impl AppState {
    fn publish(&self, update: &TickBroadcast) {
        if let Ok(json) = serde_json::to_string(update) {
            let _ = self.tx.send(json);
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SimControlBody {
    action: String,
    speed: Option<f64>,
    seed: Option<u64>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ChainToggleBody {
    halted: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AddPlayerBody {
    handle: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SleepBody {
    sleeping: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TakeoverBody {
    active: bool,
}

async fn health() -> impl IntoResponse {
    Json(serde_json::json!({
        "ok": true,
        "service": "wikigems-demo-server"
    }))
}

async fn get_state(State(state): State<AppState>) -> impl IntoResponse {
    let snap = state.world.lock().unwrap().snapshot();
    Json(snap)
}

async fn sim_control(
    State(state): State<AppState>,
    Json(body): Json<SimControlBody>,
) -> impl IntoResponse {
    let update = {
        let mut world = state.world.lock().unwrap();
        match body.action.as_str() {
            "pause" => {
                world.paused = true;
                TickBroadcast {
                    snapshot: world.snapshot(),
                    new_events: vec![],
                }
            }
            "resume" => {
                world.paused = false;
                TickBroadcast {
                    snapshot: world.snapshot(),
                    new_events: vec![],
                }
            }
            "speed" => {
                if let Some(speed) = body.speed {
                    world.speed = speed.clamp(0.25, 4.0);
                }
                TickBroadcast {
                    snapshot: world.snapshot(),
                    new_events: vec![],
                }
            }
            "step" => world.step_tick(),
            "reset" => {
                let seed = body.seed.unwrap_or(world.seed);
                world.reset(seed)
            }
            _ => {
                return (
                    StatusCode::BAD_REQUEST,
                    Json(serde_json::json!({ "error": "Unknown control action" })),
                )
                    .into_response();
            }
        }
    };
    state.publish(&update);
    Json(update).into_response()
}

async fn toggle_chain(
    State(state): State<AppState>,
    Json(body): Json<ChainToggleBody>,
) -> impl IntoResponse {
    let update = {
        let mut world = state.world.lock().unwrap();
        world.set_chain_halted(body.halted)
    };
    state.publish(&update);
    Json(update)
}

async fn add_player(
    State(state): State<AppState>,
    Json(body): Json<AddPlayerBody>,
) -> impl IntoResponse {
    let res = {
        let mut world = state.world.lock().unwrap();
        world.add_player(body.handle)
    };
    match res {
        Ok(update) => {
            state.publish(&update);
            Json(update).into_response()
        }
        Err(error) => (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({ "error": error })),
        )
            .into_response(),
    }
}

async fn set_sleep(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<SleepBody>,
) -> impl IntoResponse {
    let res = {
        let mut world = state.world.lock().unwrap();
        world.set_sleep(&id, body.sleeping)
    };
    match res {
        Ok(update) => {
            state.publish(&update);
            Json(update).into_response()
        }
        Err(error) => (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({ "error": error })),
        )
            .into_response(),
    }
}

async fn set_takeover(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<TakeoverBody>,
) -> impl IntoResponse {
    let res = {
        let mut world = state.world.lock().unwrap();
        world.set_takeover(&id, body.active)
    };
    match res {
        Ok(update) => {
            state.publish(&update);
            Json(update).into_response()
        }
        Err(error) => (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({ "error": error })),
        )
            .into_response(),
    }
}

async fn player_action(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(action): Json<PlayerAction>,
) -> impl IntoResponse {
    let res = {
        let mut world = state.world.lock().unwrap();
        world.perform_human_action(&id, action)
    };
    match res {
        Ok(update) => {
            state.publish(&update);
            Json(update).into_response()
        }
        Err(error) => (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({ "error": error })),
        )
            .into_response(),
    }
}

async fn ws_handler(ws: WebSocketUpgrade, State(state): State<AppState>) -> impl IntoResponse {
    ws.on_upgrade(move |socket| handle_ws(socket, state))
}

async fn handle_ws(socket: WebSocket, state: AppState) {
    let (mut sender, mut receiver) = socket.split();
    let initial = {
        let world = state.world.lock().unwrap();
        TickBroadcast {
            snapshot: world.snapshot(),
            new_events: vec![],
        }
    };
    if let Ok(json) = serde_json::to_string(&initial) {
        if sender.send(Message::Text(json.into())).await.is_err() {
            return;
        }
    }

    let mut rx = state.tx.subscribe();
    let send_task = tokio::spawn(async move {
        while let Ok(msg) = rx.recv().await {
            if sender.send(Message::Text(msg.into())).await.is_err() {
                break;
            }
        }
    });

    while let Some(Ok(msg)) = receiver.next().await {
        if matches!(msg, Message::Close(_)) {
            break;
        }
    }
    send_task.abort();
}

fn find_static_dir() -> Option<PathBuf> {
    if let Ok(explicit) = std::env::var("DEMO_STATIC_DIR") {
        let path = PathBuf::from(explicit);
        if path.join("index.html").exists() {
            return Some(path);
        }
    }
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    [
        manifest_dir.join("../demo-web/dist"),
        PathBuf::from("apps/demo-web/dist"),
        PathBuf::from("dist"),
    ]
    .into_iter()
    .find(|candidate| candidate.join("index.html").exists())
}

#[tokio::main]
async fn main() {
    let seed = std::env::var("DEMO_SEED")
        .ok()
        .and_then(|v| v.parse::<u64>().ok())
        .unwrap_or(42);
    let port = std::env::var("DEMO_PORT")
        .or_else(|_| std::env::var("PORT"))
        .ok()
        .and_then(|v| v.parse::<u16>().ok())
        .unwrap_or(4000);

    let world = Arc::new(Mutex::new(DemoWorld::new(seed)));
    let (tx, _) = broadcast::channel::<String>(128);
    let state = AppState {
        world: world.clone(),
        tx,
    };

    // Deterministic autonomous simulation loop.
    let ticker_state = state.clone();
    tokio::spawn(async move {
        loop {
            let (paused, speed) = {
                let w = ticker_state.world.lock().unwrap();
                (w.paused, w.speed)
            };
            let delay_ms = ((1600.0 / speed.max(0.25)) as u64).clamp(350, 5000);
            tokio::time::sleep(Duration::from_millis(delay_ms)).await;
            if paused {
                continue;
            }
            let update = {
                let mut w = ticker_state.world.lock().unwrap();
                if w.paused {
                    continue;
                }
                w.step_tick()
            };
            ticker_state.publish(&update);
        }
    });

    let mut app = Router::new()
        .route("/health", get(health))
        .route("/ws", get(ws_handler))
        .route("/api/state", get(get_state))
        .route("/api/sim/control", post(sim_control))
        .route("/api/sim/chain", post(toggle_chain))
        .route("/api/sim/players", post(add_player))
        .route("/api/sim/players/{id}/sleep", post(set_sleep))
        .route("/api/sim/players/{id}/takeover", post(set_takeover))
        .route("/api/sim/players/{id}/action", post(player_action))
        .layer(CorsLayer::permissive())
        .with_state(state);

    if let Some(static_dir) = find_static_dir() {
        let index = static_dir.join("index.html");
        println!(
            "[demo-server] serving Three.js static web app from {}",
            static_dir.display()
        );
        app = app.fallback_service(ServeDir::new(static_dir).fallback(ServeFile::new(index)));
    }

    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    println!(
        "[demo-server] WikiGems deterministic Rust + LiteSVM server on http://{addr} (seed={seed})"
    );
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .expect("bind demo server port");
    axum::serve(listener, app)
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await
        .expect("serve demo server");
}
