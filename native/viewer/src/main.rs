//! Static, local-only variant of the original two-size WebView host. No API, secret store, updater, IPC commands or remote pages.
use tauri::{Manager,AppHandle,WebviewWindowBuilder,WebviewUrl};
fn is_embedded_view(url: &tauri::Url) -> bool {
    matches!(
        (url.scheme(), url.host_str()),
        ("tauri", Some("localhost")) | ("http" | "https", Some("tauri.localhost"))
    ) && matches!(url.path(), "/" | "/index.html")
        && url.username().is_empty()
        && url.password().is_none()
        && url.port().is_none()
        && url.query().is_none()
}

fn launch_stage<R:tauri::Runtime>(app: AppHandle<R>, workspace: bool) -> Result<(), String> {
    let win = app.get_webview_window("main").ok_or("Missing launcher")?;
    if workspace {
        let _ = win.set_resizable(true);
        let _ = win.set_min_size(Some(tauri::LogicalSize::new(920.0, 620.0)));
        let (w, h) = win
            .current_monitor()
            .ok()
            .flatten()
            .map(|m| {
                let size = m.size().to_logical::<f64>(m.scale_factor());
                (
                    (size.width * 0.94).clamp(920.0, 1440.0),
                    (size.height * 0.9).clamp(620.0, 900.0),
                )
            })
            .unwrap_or((1280.0, 800.0));
        let _ = win.set_size(tauri::LogicalSize::new(w, h));
        let _ = win.center();
    } else {
        let _ = win.set_min_size(None::<tauri::LogicalSize<f64>>);
        let _ = win.set_size(tauri::LogicalSize::new(740.0, 430.0));
        let _ = win.set_resizable(false);
        if let Some(startup) = app.get_webview_window("startup") {
            if let Ok(position) = startup.outer_position() {
                let _ = win.set_position(position);
            }
        } else {
            let _ = win.center();
        }
    }
    win.show().map_err(|_| "Window unavailable")?;
    if let Some(startup) = app.get_webview_window("startup") {
        let _ = startup.close();
    }
    let _ = win.set_focus();
    Ok(())
}

fn main() {
 if std::env::args_os().nth(1).as_deref()==Some(std::ffi::OsStr::new("--build-info")) {
   println!("Orderflow Workbench {} | {}/{}",env!("CARGO_PKG_VERSION"),std::env::consts::OS,std::env::consts::ARCH); return;
 }
 let app=tauri::Builder::default().setup(|app|{
   let handle=app.handle().clone();
   let page_handle=handle.clone();
   WebviewWindowBuilder::new(&handle,"main",WebviewUrl::App("index.html".into()))
     .title("Orderflow Workbench").inner_size(740.0,430.0).center().visible(false)
     .background_color(tauri::window::Color(3,7,15,255))
     .on_navigation(is_embedded_view)
     .initialization_script(include_str!("../../src/startup_frames.js"))
     .on_page_load(move |_,event|{
       if matches!(event.event(),tauri::webview::PageLoadEvent::Finished) && is_embedded_view(event.url()) {
         let _=launch_stage(page_handle.clone(),true);
       }
     }).build()?; Ok(())
 }).build(tauri::generate_context!()).expect("could not initialize local workbench");
 app.run(|_,_|{});
}
#[cfg(test)] mod tests{
 use super::*;
 #[test] fn embedded_page_only(){
  for s in ["tauri://localhost/index.html","http://tauri.localhost/","https://tauri.localhost/index.html"]{assert!(is_embedded_view(&tauri::Url::parse(s).unwrap()));}
  for s in ["https://example.invalid/index.html","http://127.0.0.1/index.html","http://tauri.localhost/other","http://tauri.localhost/index.html?fixture=1","https://tauri.localhost:4000/"]{assert!(!is_embedded_view(&tauri::Url::parse(s).unwrap()));}
 }
}
