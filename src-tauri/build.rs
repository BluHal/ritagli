fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rerun-if-changed=src/image_thumbnail.m");
        cc::Build::new()
            .file("src/image_thumbnail.m")
            .flag("-fobjc-arc")
            .compile("image_thumbnail");
        println!("cargo:rustc-link-lib=framework=Foundation");
        println!("cargo:rustc-link-lib=framework=ImageIO");
        println!("cargo:rustc-link-lib=framework=CoreGraphics");
    }
    tauri_build::build();
}
