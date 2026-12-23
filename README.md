# Bộ công cụ làm tiện ích Aivigo

Làm một trang nhỏ chạy ngay trong [Aivigo](https://app.aivigo.tech): trên web và trong app điện thoại. Chỉ cần HTML, CSS và JavaScript. Trang gọi AI và lưu dữ liệu qua App Bridge, nên bạn không cần máy chủ hay khoá AI.

> Aivigo đang nhận tiện ích dạng **trang tĩnh**, và mở đăng ký developer theo lời mời. Làm và chạy thử trên máy thì ai cũng làm được, không cần tài khoản.

## Bắt đầu

Cần Node.js 20 trở lên và Git.

```bash
git clone https://github.com/aivigo-utilities/app-sdk.git
```

```bash
node app-sdk/cli/aivigo-app.mjs init ghi-chu-cua-toi
```

```bash
node app-sdk/cli/aivigo-app.mjs dev ghi-chu-cua-toi
```

Mở `http://localhost:4000`. Bạn có tiện ích mẫu "Ghi chú nhanh" (lưu ghi chú, tóm tắt bằng AI) trong khung giả lập. Sửa file rồi lưu, trang tự tải lại.

Khung giả lập cho bạn thử:

- sáng và tối, tiếng Việt và tiếng Anh, màn hình điện thoại, thẻ trong chat;
- hộp xin quyền, kể cả khi người dùng từ chối;
- hết lượt AI, nội dung bị chặn, hết chỗ lưu, Aivigo đang bận.

AI ở đây chỉ trả lời mẫu, và dữ liệu nằm trong trình duyệt của bạn. Trang bị áp cùng luật như khi chạy thật: script viết thẳng trong HTML hay gọi tới host chưa khai đều bị chặn.

## Các lệnh

| Lệnh | Việc | Cần khoá |
| --- | --- | --- |
| `init <id>` | Tạo tiện ích mới từ mẫu | Không |
| `dev [thư mục] [--port 4000]` | Chạy thử trên máy | Không |
| `check [thư mục]` | Quét tự động như lúc gửi, không lưu gì | Khoá test |
| `submit [thư mục] --notes "Có gì mới"` | Gửi phiên bản để duyệt | Khoá test |

Lần gửi đầu tiên làm trên web: Aivigo → trang **Developer**. Sau đó tạo khoá test ở **Khoá API** và đặt hai biến môi trường, địa chỉ API hiện cạnh khoá:

```bash
export AIVIGO_APP_KEY=avk_test_...
```

```bash
export AIVIGO_API_URL=https://...
```

Không đặt khoá trong thư mục tiện ích. Nhớ tăng `version` trong `aivigo-app.json` trước mỗi lần gửi.

## Trong repo có gì

| Thư mục | Nội dung |
| --- | --- |
| `cli/` | Lệnh `aivigo-app` và khung giả lập |
| `examples/notes/` | Tiện ích mẫu |
| `schema/aivigo-app.schema.json` | JSON Schema của `aivigo-app.json`, để editor gợi ý và báo lỗi |
| `types/aivigo-bridge.d.ts` | Kiểu TypeScript của `window.aivigo` |

## Trước khi gửi

- Không có khoá, mật khẩu, token.
- Không script hay `style="…"` viết thẳng trong HTML, không tải code từ trang khác, không `eval`.
- Dùng tốt ở màn hình 375px; có trạng thái đang tải, trống, lỗi và hết lượt AI.
- `<html lang="vi">`, tiếng Việt rõ ràng.
- Chỉ xin quyền thật sự dùng.
- Không link, mã QR hay cổng thu tiền.
- Tối đa 200 file, 3 MB.

Bộ quét kiểm tự động, rồi người của Aivigo đọc code và dùng thử trước khi đăng.

## Hỏi và góp ý

[Discussions](https://github.com/orgs/aivigo-utilities/discussions). Lỗ hổng bảo mật: xem [SECURITY.md](SECURITY.md).

Giấy phép [Apache-2.0](LICENSE). Giấy phép không cho dùng tên và logo Aivigo. Tiện ích bạn làm từ mẫu là của bạn.

---

**English.** Tools to make small pages that run inside Aivigo. Clone, run `init`, then `dev`, and open `http://localhost:4000`: no account or key needed. Aivigo takes static pages for now, and developer sign-up is by invitation.
