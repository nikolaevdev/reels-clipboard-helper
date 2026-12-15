//! Minimal Win32 bindings: WinINet uses Windows user proxy settings; CF_HDROP
//! transfers the file path, not the contents, into the system clipboard.
use std::{ffi::c_void, fs::{self, OpenOptions}, io::Write, os::windows::ffi::OsStrExt, path::{Path, PathBuf}, ptr::{null, null_mut}, thread, time::{Duration, Instant}};
use url::Url;
use uuid::Uuid;
type Handle = *mut c_void;
type Bool = i32;
const MAX_BYTES: u64 = 200 * 1024 * 1024;
const CF_HDROP: u32 = 15;
#[link(name="wininet")]
extern "system" {
    fn InternetOpenW(agent: *const u16, access: u32, proxy: *const u16, bypass: *const u16, flags: u32) -> Handle;
    fn InternetSetOptionW(h: Handle, option: u32, buffer: *mut c_void, len: u32) -> Bool;
    fn InternetOpenUrlW(h: Handle, url: *const u16, headers: *const u16, len: u32, flags: u32, context: usize) -> Handle;
    fn HttpQueryInfoW(h: Handle, info: u32, buffer: *mut c_void, len: *mut u32, index: *mut u32) -> Bool;
    fn InternetReadFile(h: Handle, buffer: *mut c_void, bytes: u32, read: *mut u32) -> Bool;
    fn InternetCloseHandle(h: Handle) -> Bool;
}
#[link(name="user32")]
extern "system" {
    fn CreateWindowExW(ex: u32, class: *const u16, name: *const u16, style: u32, x: i32, y: i32, w: i32, h: i32, parent: Handle, menu: Handle, instance: Handle, param: *mut c_void) -> Handle;
    fn DestroyWindow(h: Handle) -> Bool;
    fn MessageBoxW(h: Handle, text: *const u16, caption: *const u16, flags: u32) -> i32;
    fn OpenClipboard(h: Handle) -> Bool;
    fn CloseClipboard() -> Bool;
    fn EmptyClipboard() -> Bool;
    fn SetClipboardData(format: u32, mem: Handle) -> Handle;
}
#[link(name="kernel32")]
extern "system" {
    fn GlobalAlloc(flags: u32, bytes: usize) -> Handle;
    fn GlobalLock(mem: Handle) -> *mut c_void;
    fn GlobalUnlock(mem: Handle) -> Bool;
    fn GlobalFree(mem: Handle) -> Handle;
    fn GetModuleHandleW(name: *const u16) -> Handle;
    fn CreateMutexW(attributes: Handle, owner: Bool, name: *const u16) -> Handle;
    fn GetLastError() -> u32;
    fn CloseHandle(h: Handle) -> Bool;
}
struct Internet(Handle);
impl Drop for Internet { fn drop(&mut self) { unsafe { InternetCloseHandle(self.0); } } }
struct Window(Handle);
impl Drop for Window { fn drop(&mut self) { unsafe { DestroyWindow(self.0); } } }
struct Clipboard;
impl Drop for Clipboard { fn drop(&mut self) { unsafe { CloseClipboard(); } } }
struct Memory(Handle);
impl Drop for Memory { fn drop(&mut self) { if !self.0.is_null() { unsafe { GlobalFree(self.0); } } } }
struct PendingFile(PathBuf, bool);
impl Drop for PendingFile { fn drop(&mut self) { if !self.1 { let _ = fs::remove_file(&self.0); } } }
fn wide(s: &str) -> Vec<u16> { s.encode_utf16().chain(Some(0)).collect() }
fn err(context: &str) -> String { format!("{context}: {}", std::io::Error::last_os_error()) }
fn file_err(e: std::io::Error) -> String { format!("Ошибка временного файла: {e}") }
fn header(h: Handle, query: u32) -> Option<String> {
    let mut buffer = [0u16; 512]; let mut n = (buffer.len()*2) as u32;
    if unsafe { HttpQueryInfoW(h, query, buffer.as_mut_ptr().cast(), &mut n, null_mut()) } == 0 { return None; }
    let count = (n as usize / 2).min(buffer.len());
    Some(String::from_utf16_lossy(&buffer[..count]).trim_end_matches('\0').to_owned())
}
fn extension(content_type: &str, media_type: &str) -> Option<&'static str> {
    match (media_type, content_type.split(';').next()?.trim().to_ascii_lowercase().as_str()) {
        ("image", "image/jpeg" | "image/jpg") => Some("jpg"),
        ("image", "image/png") => Some("png"), ("image", "image/webp") => Some("webp"),
        ("image", "image/gif") => Some("gif"), ("image", "image/avif") => Some("avif"),
        ("video", "video/mp4") => Some("mp4"), ("video", "video/webm") => Some("webm"),
        ("video", "video/quicktime") => Some("mov"), _ => None,
    }
}
fn download(url: &Url, media_type: &str, dir: &Path) -> Result<PendingFile, String> {
    let start = Instant::now();
    let agent = wide("ReelsClipboard/3.0");
    let session = unsafe { InternetOpenW(agent.as_ptr(), 0, null(), null(), 0) };
    if session.is_null() { return Err(err("WinINet")); }
    let session = Internet(session);
    // CONNECT_TIMEOUT=2, SEND_TIMEOUT=5, RECEIVE_TIMEOUT=6.
    for opt in [2, 5, 6] { let mut timeout = 25_000u32;
        if unsafe { InternetSetOptionW(session.0,opt,(&mut timeout as *mut u32).cast(),4) } == 0 { return Err(err("Настройка таймаута WinINet")); }
    }
    let url = wide(url.as_str());
    let headers = wide("Accept: video/*,image/*\r\n");
    // RELOAD, NO_CACHE_WRITE, SECURE, NO_AUTO_REDIRECT, NO_COOKIES, NO_AUTH, NO_UI.
    let flags = 0x80000000 | 0x04000000 | 0x00800000 | 0x00200000 | 0x00080000 | 0x00040000 | 0x00000200;
    let request = unsafe { InternetOpenUrlW(session.0,url.as_ptr(),headers.as_ptr(),(headers.len()-1) as u32,flags,0) };
    if request.is_null() { return Err(err("Не удалось открыть CDN (проверьте VPN/proxy)")); }
    let request = Internet(request);
    let mut status = 0u32; let mut n = 4;
    if unsafe { HttpQueryInfoW(request.0,19 | 0x20000000,(&mut status as *mut u32).cast(),&mut n,null_mut()) } == 0 { return Err(err("HTTP status")); }
    if status != 200 { return Err(format!("CDN вернул HTTP {status}. Перенаправления и частичные ответы не поддерживаются.")); }
    let ct = header(request.0,1).unwrap_or_default();
    let ext = extension(&ct,media_type).ok_or("Неподдерживаемый Content-Type CDN.")?;
    let expected = header(request.0,5).and_then(|s| s.parse::<u64>().ok());
    if expected.is_some_and(|n| n == 0 || n > MAX_BYTES) { return Err("Пустой файл или превышен лимит 200 МБ.".into()); }
    let path = dir.join(format!("reels-{}.{}",Uuid::new_v4(),ext));
    let mut file = OpenOptions::new().write(true).create_new(true).open(&path).map_err(file_err)?;
    let pending = PendingFile(path,false);
    // Keep the pending guard alive until after the file handle is closed (also on failure).
    let result = (|| {
        let mut buf = vec![0u8; 128*1024]; let mut total = 0u64; let mut prefix = Vec::new();
        loop {
            if start.elapsed() > Duration::from_secs(120) { return Err("Превышено время скачивания.".into()); }
            let mut read = 0u32;
            if unsafe { InternetReadFile(request.0,buf.as_mut_ptr().cast(),buf.len() as u32,&mut read) } == 0 { return Err(err("Чтение CDN")); }
            if read == 0 { break; }
            total += u64::from(read);
            let needed = 32usize.saturating_sub(prefix.len()).min(read as usize); prefix.extend_from_slice(&buf[..needed]);
            if total > MAX_BYTES { return Err("Превышен лимит 200 МБ.".into()); }
            file.write_all(&buf[..read as usize]).map_err(file_err)?;
        }
        if total == 0 || expected.is_some_and(|n| n != total) { return Err("Файл пустой или скачан не полностью.".into()); }
        if !matches_signature(ext, &prefix) { return Err("Содержимое не соответствует типу медиа.".into()); }
        file.flush().map_err(file_err)
    })();
    drop(file);
    result?;
    Ok(pending)
}
fn clean_old_files(dir: &Path, keep: &Path) {
    // Called only while owning clipboard after replacing its contents.
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path == keep || !entry.file_type().is_ok_and(|t| t.is_file()) { continue; }
            let name = entry.file_name(); let name = name.to_string_lossy();
            let Some((id,ext)) = name.strip_prefix("reels-").and_then(|s| s.rsplit_once('.')) else { continue; };
            if Uuid::parse_str(id).is_err() || !matches!(ext,"jpg"|"png"|"webp"|"gif"|"avif"|"mp4"|"webm"|"mov") { continue; }
            if entry.metadata().and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).is_some_and(|age| age > Duration::from_secs(86400)) { let _ = fs::remove_file(path); }
        }
    }
}
fn clipboard(path: &Path, dir: &Path) -> Result<(), String> {
    // DROPFILES: DWORD pFiles, POINT, BOOL fNC, BOOL fWide; size = 20 bytes.
    let utf16: Vec<u16> = path.as_os_str().encode_wide().chain([0,0]).collect();
    let mut data = vec![0u8;20]; data[..4].copy_from_slice(&20u32.to_le_bytes()); data[16..20].copy_from_slice(&1u32.to_le_bytes());
    for c in utf16 { data.extend_from_slice(&c.to_le_bytes()); }
    let mut mem = Memory(unsafe { GlobalAlloc(0x0002,data.len()) });
    if mem.0.is_null() { return Err(err("GlobalAlloc")); }
    let ptr = unsafe { GlobalLock(mem.0) };
    if ptr.is_null() { return Err(err("GlobalLock")); }
    unsafe { std::ptr::copy_nonoverlapping(data.as_ptr(),ptr.cast::<u8>(),data.len()); GlobalUnlock(mem.0); }
    let class = wide("STATIC"); let title = wide("Reels Clipboard");
    let window = Window(unsafe { CreateWindowExW(0,class.as_ptr(),title.as_ptr(),0,0,0,0,0,null_mut(),null_mut(),GetModuleHandleW(null()),null_mut()) });
    if window.0.is_null() { return Err(err("Не удалось создать скрытое окно clipboard")); }
    let mut opened = false;
    for _ in 0..20 { if unsafe { OpenClipboard(window.0) } != 0 { opened = true; break; } thread::sleep(Duration::from_millis(50)); }
    if !opened { return Err(err("Буфер обмена занят")); }
    let _clipboard = Clipboard;
    if unsafe { EmptyClipboard() } == 0 { return Err(err("EmptyClipboard")); }
    if unsafe { SetClipboardData(CF_HDROP,mem.0) }.is_null() { return Err(err("SetClipboardData")); }
    mem.0 = null_mut(); // Windows owns the memory after SetClipboardData succeeds.
    clean_old_files(dir,path);
    Ok(())
}
pub fn copy(url: &Url, media_type: &str) -> Result<String,String> {
    let dir = PathBuf::from(std::env::var_os("LOCALAPPDATA").ok_or("LOCALAPPDATA не найден.")?).join("ReelsClipboard").join("media");
    fs::create_dir_all(&dir).map_err(file_err)?;
    let mut file = download(url,media_type,&dir)?;
    clipboard(&file.0,&dir)?;
    file.1 = true;
    Ok(file.0.file_name().unwrap_or_default().to_string_lossy().into_owned())
}

fn matches_signature(ext: &str, b: &[u8]) -> bool {
    match ext {
        "jpg" => b.starts_with(&[0xff, 0xd8, 0xff]),
        "png" => b.starts_with(b"\x89PNG\r\n\x1a\n"),
        "gif" => b.starts_with(b"GIF87a") || b.starts_with(b"GIF89a"),
        "webp" => b.starts_with(b"RIFF") && b.get(8..12) == Some(&b"WEBP"[..]),
        "mp4" | "mov" | "avif" => b.get(4..8) == Some(&b"ftyp"[..]),
        "webm" => b.starts_with(&[0x1a,0x45,0xdf,0xa3]),
        _ => false,
    }
}
pub struct Instance(Handle);
impl Drop for Instance { fn drop(&mut self) { unsafe { CloseHandle(self.0); } } }
pub fn single_instance() -> Result<Instance, &'static str> {
    let name = wide("Local\\ReelsClipboard-v3-copy");
    let h = unsafe { CreateMutexW(null_mut(), 0, name.as_ptr()) };
    let last = unsafe { GetLastError() };
    if h.is_null() { return Err("Не удалось создать блокировку приложения."); }
    let guard = Instance(h);
    if last == 183 { return Err("Другое копирование уже выполняется."); }
    Ok(guard)
}
pub fn notice(message: &str, error: bool) {
    let text = wide(message); let caption = wide("Reels Clipboard");
    unsafe { MessageBoxW(null_mut(), text.as_ptr(), caption.as_ptr(), if error { 0x10 } else { 0x40 }); }
}
pub fn confirm(kind: &str, host: &str) -> bool {
    let kind = if kind == "video" { "видео" } else { "фото" };
    let text = wide(&format!("Скачать {kind} с {host} и заменить содержимое буфера обмена?\n\nПодтверждайте только собственные запросы и разрешённый контент."));
    let caption = wide("Reels Clipboard — подтверждение");
    // MB_YESNO | MB_ICONQUESTION | MB_DEFBUTTON2; No is default.
    unsafe { MessageBoxW(null_mut(), text.as_ptr(), caption.as_ptr(), 0x4 | 0x20 | 0x100) == 6 }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn signatures() {
        assert!(matches_signature("jpg", &[0xff, 0xd8, 0xff, 0]));
        assert!(matches_signature("mp4", b"\0\0\0\x18ftypisom"));
        assert!(!matches_signature("mp4", b"<html>oops"));
        assert!(!matches_signature("png", b"MZ"));
    }
}
