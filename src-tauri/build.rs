fn main() {
    // tauri-build simgeleri izlemez: yalnız simge değişince exe eskisiyle kalıyordu.
    println!("cargo:rerun-if-changed=icons");
    tauri_build::build()
}
