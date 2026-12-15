#![cfg_attr(all(windows, not(test)), windows_subsystem = "windows")]
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use url::Url;

const MAX_URI: usize = 7500;
#[derive(Debug)]
struct Request { url: Url, kind: &'static str }
fn parse(raw: &str) -> Result<Request, &'static str> {
    if raw.len() > MAX_URI || !raw.is_ascii() { return Err("Недопустимая длина или формат запроса."); }
    let body = raw.strip_prefix("reelsclipboard://copy/v1/").ok_or("Неизвестный протокол или версия.")?;
    let (kind, payload) = body.split_once('/').ok_or("Некорректный запрос.")?;
    let kind = match kind { "image" => "image", "video" => "video", _ => return Err("Неизвестный тип файла.") };
    if payload.is_empty() || !payload.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_') { return Err("Некорректные данные запроса."); }
    let decoded = URL_SAFE_NO_PAD.decode(payload).map_err(|_| "Некорректная кодировка.")?;
    let text = std::str::from_utf8(&decoded).map_err(|_| "Некорректная ссылка.")?;
    if !text.starts_with("https://") || text.chars().any(|c| c.is_control() || c.is_whitespace() || c == '\\') { return Err("Недопустимая ссылка."); }
    // Reject raw authority credentials and explicit ports (including :443).
    let authority = text[8..].split(['/', '?', '#']).next().unwrap_or("");
    if authority.contains(['@', ':', '%']) { return Err("Недопустимый адрес CDN."); }
    let url = Url::parse(text).map_err(|_| "Некорректная ссылка.")?;
    let host = url.host_str().unwrap_or("");
    if url.scheme() != "https" || !url.username().is_empty() || url.password().is_some() || url.port().is_some() || url.fragment().is_some() ||
        !["cdninstagram.com", "fbcdn.net"].iter().any(|s| host == *s || host.ends_with(&format!(".{s}"))) {
        return Err("Разрешены только HTTPS-ссылки на CDN Instagram/Meta.");
    }
    Ok(Request { url, kind })
}
#[cfg(windows)]
mod windows;
#[cfg(windows)]
fn main() {
    let args: Vec<_> = std::env::args_os().skip(1).collect();
    if args.is_empty() { windows::notice("Reels Clipboard установлен. Откройте Instagram с установленным userscript и нажмите кнопку над медиа.", false); return; }
    let request = match (args.len(), args.first().and_then(|a| a.to_str())) {
        (1, Some(s)) => parse(s), _ => Err("Ожидается один корректный URL-протокол.")
    };
    let request = match request { Ok(r) => r, Err(e) => { windows::notice(e, true); return; } };
    let _guard = match windows::single_instance() { Ok(g) => g, Err(e) => { windows::notice(e, true); return; } };
    if !windows::confirm(request.kind, request.url.host_str().unwrap_or("")) { return; }
    match windows::copy(&request.url, request.kind) {
        Ok(_) => windows::notice("Файл в буфере обмена. Нажмите OK, затем Ctrl+V в нужном приложении.", false),
        Err(e) => windows::notice(&e, true),
    }
}
#[cfg(not(windows))]
fn main() { eprintln!("Reels Clipboard requires Windows."); }
#[cfg(test)]
mod tests {
    use super::*;
    fn uri(kind: &str, url: &str) -> String { format!("reelsclipboard://copy/v1/{kind}/{}", URL_SAFE_NO_PAD.encode(url)) }
    #[test] fn valid() {
        let u = "https://scontent.cdninstagram.com/a.mp4?x=1&y=%2B";
        let r = parse(&uri("video", u)).unwrap(); assert_eq!(r.kind, "video"); assert_eq!(r.url.as_str(), u);
        assert!(parse(&uri("image", "https://a.fbcdn.net/a.jpg")).is_ok());
    }
    #[test] fn rejects_urls() {
        for u in ["http://cdninstagram.com/a", "https://cdninstagram.com.evil.test/a", "https://evilcdninstagram.com/a", "https://cdninstagram.com@evil.test/a", "https://user@cdninstagram.com/a", "https://cdninstagram.com:443/a", "https://cdninstagram.com:444/a", "https://127.0.0.1/a", "https://instagram.com/a", "https://cdninstagram.com/a#x", "https://cdninstagram.com/a\n", "https://cdninstagram.com\\@evil.test/a", "https://%63dninstagram.com/a"] { assert!(parse(&uri("video",u)).is_err(), "{u}"); }
    }
    #[test] fn rejects_bad_protocol() {
        for s in ["reelsclipboard://copy/v2/video/abc", "reelsclipboard://copy/v1/other/abc", "reelsclipboard://copy/v1/video/", "reelsclipboard://copy/v1/video/abc%22", "reelsclipboard://copy/v1/video/abc?x", "reelsclipboard://copy/v1/video/abc/def", "reelsclipboard://copy/v1/video/a", "https://example.com/"] { assert!(parse(s).is_err(), "{s}"); }
        assert!(parse(&uri("video", &format!("https://cdninstagram.com/{}", "x".repeat(8000)))).is_err());
    }
    #[test] fn js_fixture() {
        let s = include_str!("../../tests/protocol-fixture.txt").trim();
        assert_eq!(parse(s).unwrap().url.as_str(), "https://scontent.cdninstagram.com/a.mp4?x=1&y=%2B");
    }
}
