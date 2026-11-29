const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8080/api';
let accessToken = null;

function normalizeText(value) {
  if (typeof value === 'string') return value.normalize('NFC');
  if (Array.isArray(value)) return value.map(normalizeText);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalizeText(item)]));
  }
  return value;
}

const localizedErrors = {
  'Account temporarily locked after too many failed sign-in attempts.': 'Tài khoản tạm khóa do đăng nhập sai nhiều lần.',
  'The current password is incorrect.': 'Mật khẩu hiện tại không đúng.',
  'The new password must differ from the current password.': 'Mật khẩu mới phải khác mật khẩu hiện tại.',
  'The email address or password is incorrect.': 'Email hoặc mật khẩu không chính xác.',
  'The session is invalid or has expired.': 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.',
  'You are not authorized to perform this action.': 'Bạn không có quyền thực hiện thao tác này.',
  'The email address is already in use.': 'Email đã được sử dụng.',
  'User account not found.': 'Không tìm thấy tài khoản.',
  'You cannot disable or lower the role of your own account.': 'Không thể tự khóa hoặc hạ quyền tài khoản đang sử dụng.',
  'At least one active administrator must remain.': 'Hệ thống cần ít nhất một quản trị viên đang hoạt động.',
  'You cannot delete your own account.': 'Không thể xóa tài khoản đang sử dụng.',
  'Category not found.': 'Không tìm thấy chuyên mục.',
  'Article not found.': 'Không tìm thấy bài viết.',
  'Topic not found.': 'Không tìm thấy chủ đề.',
  'Media item not found.': 'Không tìm thấy nội dung media.',
  'The article slug is already in use.': 'Đường dẫn bài viết đã được sử dụng.',
  'The category is invalid.': 'Chuyên mục không hợp lệ.',
  'One or more topics are invalid.': 'Một hoặc nhiều chủ đề không hợp lệ.',
  'The media slug is already in use.': 'Đường dẫn media đã được sử dụng.',
  'The category slug is already in use.': 'Đường dẫn chuyên mục đã được sử dụng.',
  'The category is used by articles or media. Deactivate it instead of deleting it.': 'Chuyên mục đang được bài viết hoặc media sử dụng. Hãy ẩn chuyên mục thay vì xóa.',
  'The topic slug is already in use.': 'Đường dẫn chủ đề đã được sử dụng.',
  'One or more articles are invalid.': 'Một hoặc nhiều bài viết không hợp lệ.',
  'Only site.* and seo.* settings may be updated.': 'Chỉ cho phép cập nhật cấu hình site.* và seo.*.',
  'The setting value exceeds the maximum length.': 'Giá trị cài đặt quá dài.',
  'A slug may contain only lowercase ASCII letters, digits, and hyphens.': 'Slug chỉ được chứa chữ thường không dấu, số và dấu gạch ngang.',
  'The image file is empty.': 'Tệp ảnh đang trống.',
  'The image file must be 10 MB or smaller.': 'Dung lượng ảnh tối đa là 10 MB.',
  'Invalid image file name.': 'Tên tệp ảnh không hợp lệ.',
  'The image could not be saved.': 'Không thể lưu ảnh.',
  'The image file could not be read.': 'Không thể đọc tệp ảnh.',
  'Use a PNG, JPEG, GIF, or WebP image.': 'Chỉ hỗ trợ ảnh PNG, JPEG, GIF hoặc WebP.',
};

async function request(path, options = {}, retry = true) {
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers = { Accept: 'application/json', ...(options.body && !isFormData ? { 'Content-Type': 'application/json' } : {}), ...options.headers };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  let response = await fetch(`${API_URL}${path}`, { ...options, headers, credentials: 'include' });
  if (response.status === 401 && retry && !path.startsWith('/auth/')) {
    const refreshed = await refreshSession();
    if (refreshed) return request(path, options, false);
  }
  if (!response.ok) {
    let message = `Yêu cầu không thành công (${response.status})`;
    try { const data = await response.json(); message = data.message || data.detail || message; message = localizedErrors[message] || message; } catch {}
    throw new Error(message);
  }
  if (response.status === 204) return null;
  return normalizeText(await response.json());
}

export async function refreshSession() {
  try { const data = await request('/auth/refresh', { method: 'POST' }, false); accessToken = data.accessToken; return data.user; }
  catch { accessToken = null; return null; }
}
export const api = {
  get: (path) => request(path),
  post: (path, body) => request(path, { method: 'POST', body: JSON.stringify(body) }),
  put: (path, body) => request(path, { method: 'PUT', body: JSON.stringify(body) }),
  patch: (path, body) => request(path, { method: 'PATCH', body: JSON.stringify(body) }),
  delete: (path) => request(path, { method: 'DELETE' }),
  async uploadImage(file) {
    const body = new FormData();
    body.append('file', file);
    const uploaded = await request('/admin/uploads/images', { method: 'POST', body });
    return { ...uploaded, url: new URL(uploaded.url, API_URL).toString() };
  },
  async login(body) { const data = await request('/auth/login', { method: 'POST', body: JSON.stringify(body) }, false); accessToken = data.accessToken; return data.user; },
  async logout() { try { await request('/auth/logout', { method: 'POST' }, false); } finally { accessToken = null; } },
  async me() { if (!accessToken) { const user = await refreshSession(); if (!user) throw new Error('Phiên đăng nhập đã hết hạn.'); return user; } return request('/auth/me'); },
};
