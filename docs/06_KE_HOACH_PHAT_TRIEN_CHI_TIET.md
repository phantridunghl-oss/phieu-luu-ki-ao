# Kế hoạch Phát triển Chi tiết (10 Giai đoạn) — **PHIÊU LƯU KÌ ẢO**

> Mỗi giai đoạn chỉ được đánh dấu hoàn thành khi có mã nguồn thực tế, hướng dẫn chạy rõ ràng và vượt qua kiểm thử tương ứng.

---

## Tổng quan Lộ trình

| Giai đoạn | Tên giai đoạn | Trọng tâm & Đầu ra | Tiêu chí Nghiệm thu (DoD) |
|---|---|---|---|
| **1** | **Phân tích tài liệu & Thiết kế** | Trích xuất Excel 9.999 cấp + 56 ảnh từ 13 file gốc; bộ JSON configs; module `combatMath.ts` BigInt; 6 tài liệu thiết kế; SQL migration; test đối chiếu 9.999 cấp. | `verify_stage1.ps1` báo `0 mismatches` trên cả 9.999 cấp, ma trận 14×14 và ca mô phỏng BigInt. *(Đã hoàn thành ở bước này)* |
| **2** | **Khởi tạo dự án & Vòng lặp Phaser** | Cài Node.js/Git, khởi tạo monorepo TypeScript (`client`, `server`, `shared`), Phaser 3 + Vite + màn hình chính responsive. | Chạy được `npm run dev`, hiển thị nhân vật ở giữa màn hình trên trình duyệt PC & giả lập mobile. |
| **3** | **Nhân vật & Hệ thống Chiến đấu cơ bản** | Di chuyển 8 hướng (phím + joystick ảo), đánh thường, 3 tuyến kỹ năng (khởi đầu với Kim Cô Bổng + mở rộng Nỏ/Tứ Kiếm), hiển thị HP/Công/Cảnh giới/EXP khớp BigInt. | Di chuyển mượt, dùng chiêu thức có cooldown/hiệu ứng, tăng cấp/cảnh giới tính đúng theo `combatMath.ts`. |
| **4** | **Bản đồ Thế giới & Dịch chuyển** | Nạp bản đồ JSON cho 7 khu vực Tây Du (Thiên Cung → Kim Sí Lĩnh), vùng va chạm, NPC Lò Rèn, cổng dịch chuyển, nhạc nền theo khu vực. | Di chuyển giữa Thiên Cung và cả 6 khu vực quái qua cổng dịch chuyển, không xuyên tường. |
| **5** | **Quái vật, Tinh anh & Đấu trường Boss** | AI tuần tra/truy đuổi/bao vây/ẩn cát/chặn khiên/bổ nhào; 3 Đấu trường Boss nhiều giai đoạn; rơi vật phẩm đúng tỉ lệ & thưởng +10% khắc chế không trúng đòn. | Đánh bại đủ 6 loại quái/tinh anh và 3 Boss khu vực; vật phẩm rơi khớp bảng tài liệu. |
| **6** | **Túi đồ, Trang bị, Lò Rèn & Tu luyện** | UI Túi đồ, Trang bị Giáp Tề Thiên 4 món, Lò Rèn 5 cấp + 5 sao + Phúc Duyên 100 điểm, quy đổi 10 mảnh = 1, giao diện Nỏ Liên Châu & Tứ Kiếm. | Nhặt đủ nguyên liệu rèn được từ Phàm Thiết lên cấp tiếp theo, chỉ số & ngoại hình đổi đúng. |
| **7** | **Tài khoản Supabase & Lưu trữ Đám mây** | Màn hình Đăng ký, Đăng nhập, Xác minh email, Quên/Đổi mật khẩu, Tạo/Chọn nhân vật; kết nối `0001_initial_schema.sql`; Auto-save & khôi phục đa thiết bị. | Đăng nhập trên thiết bị/trình duyệt khác lấy lại nguyên vẹn nhân vật, cấp, túi đồ và tiến trình. |
| **8** | **MMORPG Thời gian thực (Colyseus)** | Colyseus Server authoritative, đồng bộ nhiều người chơi cùng bản đồ, Tổ đội 4 người, Chat Thế giới/Nhóm, đánh Boss nhiều người & chia thưởng xác thực. | Mở 2–4 client thấy nhau di chuyển/đánh chiêu theo thời gian thực, đánh Boss chung nhận thưởng từ server. |
| **9** | **Tối ưu Mobile & PWA** | Tối ưu cụm nút cảm ứng ngang/dọc, object pooling hiệu suất 60fps trên điện thoại, manifest PWA + Service Worker cài đặt lên màn hình chính Android/iOS. | Chơi ổn định trên trình duyệt Android/iOS, không bị UI che khuất nhân vật, cài được PWA. |
| **10** | **Kiểm thử tổng thể, GitHub & Triển khai** | Commit đầy đủ theo tính năng lên nhánh `develop`/`main`, push GitHub sau khi xác nhận quyền truy cập, deploy server + client, kiểm thử end-to-end thực tế. | Mã nguồn nằm trên GitHub, game chạy online thực tế với đăng nhập & lưu cloud hoạt động 100%. |
