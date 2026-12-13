use serde::Deserialize;

#[derive(Deserialize, ts_rs::TS)]
#[serde(rename_all = "lowercase")]
pub enum ControlAction {
    Pause,
    Resume,
    Step,
    Speed,
    Reset,
    #[serde(other)]
    #[ts(skip)]
    Unknown,
}

#[derive(Deserialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
pub struct SimControlBody {
    pub action: ControlAction,
    #[ts(optional)]
    pub speed: Option<f64>,
    #[ts(optional)]
    pub seed: Option<u64>,
}

#[derive(Deserialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
pub struct ChainToggleBody {
    pub halted: bool,
}

#[derive(Deserialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
pub struct AddPlayerBody {
    #[ts(optional)]
    pub handle: Option<String>,
}

#[derive(Deserialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
pub struct SleepBody {
    pub sleeping: bool,
}

#[derive(Deserialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
pub struct TakeoverBody {
    pub active: bool,
}
