mod fs_ops;
mod pty_manager;

use pty_manager::PtyState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(PtyState::default())
        .invoke_handler(tauri::generate_handler![
            fs_ops::get_platform,
            fs_ops::get_quick_access,
            fs_ops::list_roots,
            fs_ops::list_dir,
            fs_ops::create_dir,
            fs_ops::create_file,
            fs_ops::rename_entry,
            fs_ops::copy_entries,
            fs_ops::move_entries,
            fs_ops::trash_entries,
            fs_ops::open_entry,
            fs_ops::read_text_file,
            fs_ops::write_text_file,
            fs_ops::list_external_apps,
            fs_ops::reveal_in_os_explorer,
            fs_ops::open_with_app,
            pty_manager::pty_spawn,
            pty_manager::pty_write,
            pty_manager::pty_resize,
            pty_manager::pty_cd,
            pty_manager::pty_kill,
        ])
        .run(tauri::generate_context!())
        .expect("error while running FileSangam");
}
