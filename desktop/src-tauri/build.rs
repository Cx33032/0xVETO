fn main() {
    let manifest = tauri_build::AppManifest::new().commands(&["enable_protection", "save_budget"]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("could not build the desktop application");
}
