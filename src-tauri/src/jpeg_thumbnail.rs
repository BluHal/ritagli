use std::{
    ffi::{c_char, c_void, CString},
    os::unix::ffi::OsStrExt,
    path::Path,
    slice,
};

#[link(name = "CoreFoundation", kind = "framework")]
unsafe extern "C" {
    fn CFDataGetBytePtr(data: *const c_void) -> *const u8;
    fn CFDataGetLength(data: *const c_void) -> isize;
    fn CFRelease(value: *const c_void);
}

unsafe extern "C" {
    fn contact_sheet_jpeg_thumbnail(path: *const c_char, size: u32) -> *const c_void;
}

pub fn load(path: &Path, size: u32) -> Option<Vec<u8>> {
    let extension = path.extension()?.to_str()?;
    if size > 320
        || !(extension.eq_ignore_ascii_case("jpeg") || extension.eq_ignore_ascii_case("jpg"))
    {
        return None;
    }
    let path = CString::new(path.as_os_str().as_bytes()).ok()?;
    // Image I/O returns one retained CFData value. Copy its bytes before releasing it.
    unsafe {
        let data = contact_sheet_jpeg_thumbnail(path.as_ptr(), size);
        if data.is_null() {
            return None;
        }
        let length = CFDataGetLength(data);
        let bytes = (length > 0)
            .then(|| slice::from_raw_parts(CFDataGetBytePtr(data), length as usize).to_vec());
        CFRelease(data);
        bytes
    }
}
