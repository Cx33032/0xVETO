mod session;

use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};

use session::{Budget, Currency, Session};

#[tauri::command]
fn enable_protection(app: AppHandle, session: State<'_, Mutex<Session>>) -> Result<Budget, String> {
    let directory = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let mut session = session.lock().map_err(|_| "Please restart the app.")?;
    session.enable(&directory).map_err(|e| e.to_string())
}

#[tauri::command]
fn save_budget(
    app: AppHandle,
    session: State<'_, Mutex<Session>>,
    amount: f64,
    currency: Option<Currency>,
) -> Result<Budget, String> {
    let directory = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let mut session = session.lock().map_err(|_| "Please restart the app.")?;
    session
        .save(&directory, amount, currency.unwrap_or(Currency::Usdt))
        .map_err(|e| e.to_string())
}

fn main() {
    tauri::Builder::default()
        .manage(Mutex::new(Session::default()))
        .invoke_handler(tauri::generate_handler![enable_protection, save_budget])
        .run(tauri::generate_context!())
        .expect("could not run 0xVETO");
}
