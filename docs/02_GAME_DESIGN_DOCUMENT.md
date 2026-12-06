# Tài liệu Thiết kế Trò chơi (Game Design Document) — **PHIÊU LƯU KÌ ẢO**

- **Tên dự án**: PHIÊU LƯU KÌ ẢO
- **Thể loại**: MMORPG Hành động Tiên Hiệp 2D Top-Down (Action RPG)
- **Nền tảng mục tiêu**: Trình duyệt di động Android & iOS (HTML5 / Phaser 3 + PWA, hỗ trợ xoay ngang ưu tiên chiến đấu và dọc khi quản lý)
- **Ngôn ngữ giao diện**: Tiếng Việt 100%

---

## 1. Tầm nhìn & Vòng lặp Trò chơi Cốt lõi (Core Loop)

Người chơi nhập vai tu sĩ bước vào hành trình tu tiên từ **Luyện Khí Tầng 1** đến **Đạo Tổ Đỉnh Phong (Cấp 9.999)**, chinh phục 3 tuyến thần khí huyền thoại (**Như Ý Kim Cô Bổng**, **Nỏ Liên Châu**, **Tru Tiên Tứ Kiếm**) và hợp sức cùng đạo hữu đánh bại các Boss khu vực.

```mermaid
flowchart LR
    A["Thiên Cung (Sảnh chờ & Lò rèn)"] --> B["Dịch chuyển đến Khu vực Quái"]
    B --> C["Chiến đấu & Dùng kỹ năng khắc chế"]
    C --> D["Nhặt EXP, Vàng, Nguyên liệu & Mảnh hiếm"]
    D --> E["Tu luyện tăng cấp & Đột phá Cảnh giới"]
    D --> F["Quay về Thiên Cung Rèn / Nâng sao vũ khí & giáp"]
    E --> G["Khiêu chiến Đấu trường Boss (3 lượt/ngày)"]
    F --> G
    G --> D
```

---

## 2. Hệ thống Cảnh giới & Tu luyện (14 Đại Cảnh Giới — 9.999 Cấp)

Cảnh giới được máy chủ tự động tính theo cấp độ dựa trên `Cap_va_chi_so_9999lv.xlsx`:
- **Hạ Giới (1 – 2.800)**: Luyện Khí (1–13, hiển thị `Tầng 1`..`Tầng 13`), Trúc Cơ (14–50), Kết Đan (51–120), Nguyên Anh (121–250), Hóa Thần (251–450), Luyện Hư (451–750), Hợp Thể (751–1.200), Đại Thừa (1.201–1.900), Độ Kiếp (1.901–2.800). Mỗi đại cảnh giới (trừ Luyện Khí) chia 4 tiểu cảnh giới: `Sơ kỳ`, `Trung kỳ`, `Hậu kỳ`, `Đại viên mãn`.
- **Tiên Giới (2.801 – 9.999)**: Chân Tiên (2.801–4.000), Kim Tiên (4.001–5.400), Thái Ất Ngọc Tiên (5.401–7.000), Đại La Kim Tiên (7.001–8.500), Đạo Tổ (8.501–9.999). Chia 4 tiểu cảnh giới: `Sơ kỳ`, `Trung kỳ`, `Hậu kỳ`, `Đỉnh phong`.
- **Áp chế cảnh giới**: Chênh lệch 1 đại cảnh giới tạo chênh lệch **×4** (hoặc **÷4**) sát thương không giới hạn số bậc, phản ánh đúng tinh thần tu tiên "lấy yếu thắng mạnh là cực kỳ hiếm" (chỉ `Tuyệt Tiên Diệt Thế` được phép bỏ qua 1 bậc áp chế).

---

## 3. Hệ thống 3 Tuyến Vũ Khí & Giáp

### 3.1. Như Ý Kim Cô Bổng (Cận chiến chuyển dạng)
- **Hai Pháp Tướng** (chuyển đổi tức thì qua `Thu Phóng Tự Như`, hồi 3s / Cấp 2 còn 2,5s):
  - **Tiểu Tướng**: tốc độ đánh nhanh, tầm ngắn, di chuyển linh hoạt; né vũng lửa Hỏa Diệm Yêu.
  - **Đại Tướng**: đánh chậm, phạm vi rộng, sát thương lớn; quét đàn Yêu Lang và phản công Kim Sí Đại Bàng. Đổi từ Tiểu → Đại Tướng giúp đòn kế tiếp gây thêm **+30% sát thương**.
- **Bộ 6 kỹ năng**: `Hoành Tảo Thiên Quân` (combo 3 đòn, đòn 3 hất tung), `Thu Phóng Tự Như`, `Định Hải Thần Châm` (cắm cột choáng 1,5s/2s), `Cân Đẩu Vân Phi Kích` (lao lên không rồi đập xuống, Đại Tướng vùng nổ x2), `Thất Thập Nhị Biến` (triệu hồi 3→4 phân thân trong 8s, 40%→50% sát thương), `Đại Náo Thiên Cung` (3→5 nhịp đập, **miễn nhiễm khống chế** khi thi triển).
- **Nội tại `Tề Thiên Chiến Ý`**: đánh trúng tích điểm, đủ 100 vào trạng thái **Bạo Thể** 6s (8s ở cấp 4), tăng tốc đánh và giảm hồi chiêu.
- **Giáp `Tề Thiên Hoàng Kim Bộ`**: 4 món (`Phượng Sí Tử Kim Quán` 20%, `Tỏa Tử Hoàng Kim Giáp` 40%, `Kim Tinh Hộ Uyển` 15%, `Bộ Vân Lý` 25%); mở hiệu ứng bộ 2 món ở cấp 2, hiệu ứng riêng từng món ở cấp 3, hiệu ứng bộ 4 món (khiên 10% HP khi đổi Pháp Tướng) ở cấp 4, tăng +20% toàn bộ hiệu ứng giáp ở cấp 5.

### 3.2. Nỏ Liên Châu (Tầm xa cơ động)
- **Thanh `Linh Tiễn` (0–8 viên)**: đòn đánh thường `Liên Châu Tật Xạ` bắn 3 phát (60% sát thương/phát), mỗi phát trúng hồi 1 Linh Tiễn; hết 0 viên cần **2 giây nạp lại** (tạo khoảng hở cho quái áp sát).
- **Kỹ năng**: `Tam Tinh Phân Ảnh` (3 tiễn hình quạt xuyên giáp, tiêu hao 3 viên), `Thiên Cơ Khóa Mục` (nhắm 1,5s, tiễn kế chắc chắn chí mạng + làm chậm 30% trong 3s), `Địa Võng Tiễn` (vùng lưới 4s giữ chân, tiêu hao 2 viên), `Vạn Tiễn Quy Tông` (dùng toàn bộ tối đa 8 viên, 5 nhịp mưa tiễn, mỗi viên thừa +10% sát thương), `Thần Nỏ Giáng Thế` (8s tự nạp vô hạn, bắn mỗi 0,15s).
- **Nội tại `Cao Lỗ Truyền Thừa`**: khi đủ 8 Linh Tiễn, đòn kế bắn thêm 1 tiễn ngọc và hồi mana.
- **5 cấp ngoại hình**: `1. Mộc Nỏ` → `2. Thanh Ngọc` → `3. Bích Ngọc` → `4. Linh Ngọc` → `5. Thần Nỏ Cao Lỗ`.

### 3.3. Tru Tiên Tứ Kiếm (Tứ kiếm & Kiếm Trận)
- Gồm 4 thanh kiếm thu thập qua 4 chương nhiệm vụ mở khóa theo cảnh giới:
  1. **Tru Tiên Kiếm** (Sát · Hỏa — Đỏ, mở từ Kết Đan cấp 51): Nội tại `Sát Khí Tích Lũy` (10 tầng, +3%/tầng), `Huyết Ảnh Trảm`, `Kiếm Khí Xung Thiên`, `Tru Tiên Nhất Kiếm`.
  2. **Lục Tiên Kiếm** (Mộc · Hồi phục — Xanh lá, mở từ Nguyên Anh cấp 121): Nội tại `Sinh Cơ` (hút máu 5%), `Lục Diệp Phi Kiếm`, `Thanh Mộc Giam`, `Vạn Diệp Quy Nguyên`.
  3. **Hãm Tiên Kiếm** (Thủy · Khống chế — Xanh dương, mở từ Hóa Thần cấp 251): Nội tại `Trọng Áp` (làm chậm 10%/đòn), `Hãm Không Ấn`, `Thủy Ngục`, `Hãm Tiên Đại Trận`.
  4. **Tuyệt Tiên Kiếm** (Kim · Chí mạng — Tím, mở từ Luyện Hư cấp 451): Nội tại `Tuyệt Mệnh` (x2 tỉ lệ chí mạng khi địch <30% HP), `Ảnh Độn Kích`, `Phá Giáp Chỉ`, `Tuyệt Tiên Diệt Thế` (chí mạng chắc chắn, **bỏ qua 1 bậc áp chế**).
- **Tru Tiên Kiếm Trận** (Hợp Thể cấp 751+): khi đủ 4 kiếm, 4 kiếm bay quanh nhân vật tự đánh theo thứ tự `Đỏ → Xanh lá → Xanh dương → Tím`, nạp bằng thanh `Kiếm Ý`.

---

## 4. Thế giới Mở, Quái vật & Đấu trường Boss

- **7 khu vực cốt lõi**: `Thiên Cung` (khu an toàn, Lò Rèn, Cổng Dịch Chuyển), `Hoa Quả Sơn`, `Hỏa Diệm Sơn`, `Hắc Phong Sơn`, `Lưu Sa Hà`, `Đông Hải`, `Kim Sí Lĩnh`.
- **3 đấu trường Boss Tây Du**: `Đỉnh Hắc Phong Đài` (Hắc Phong Đại Vương), `Vân Đỉnh Kim Sí Đài` (Kim Sí Đại Bàng Vương), `Long Cung Bảo Điện` (Đông Hải Long Vương).
- **Mở rộng theo tài liệu**: 5 khu/3 Boss tuyến `Nỏ Liên Châu` (Cổ Loa Thành Ngoại, Thanh Ngọc Cốc, Thiên Cơ Các, Mộ Tướng Cao Lỗ, Đền Thờ Cao Lỗ) và 5 chương/5 Boss tuyến `Tru Tiên Tứ Kiếm`.
- **AI Quái & Cơ chế đối kháng**: Quái không đứng yên chịu đòn — mỗi loài có hành vi tuần tra, phát hiện, truy đuổi, né/chặn/ẩn thân/triệu hồi, và quay về vị trí gốc. Đánh đúng kỹ năng khắc chế mà không trúng đòn thưởng **+10% nguyên liệu**.

---

## 5. Lò Rèn, Trang bị & Kinh tế Nguyên liệu

- Đặt tại trung tâm **Thiên Cung** (`Lò Rèn Thần Khí`).
- **Hệ thống Sao & Cấp**: mỗi cấp có 5 sao (+4% chỉ số/sao, tối đa +20%). Đạt đủ 5 sao mới được đột phá cấp tiếp theo (Cấp 1→5: Phàm Thiết → Huyền Thiết → Tử Kim → Thần Thiết → Như Ý Kim Cô).
- **Bảo hiểm Phúc Duyên**: nâng cấp thất bại **không tụt cấp**, mất 50% nguyên liệu và tích điểm Phúc Duyên; đủ **100 điểm** lần kế tiếp thành công **100%**.
- **Quy đổi mảnh hiếm**: 10 mảnh hiếm (`Phượng Vũ`, `Định Hải Thần Thiết`, `Thần Cơ Lõi Nỏ`, `Tiên Khí Kiếm Hồn`) đổi 1 nguyên liệu hoàn chỉnh.
- **Giới hạn Boss**: 3 lượt miễn phí/ngày/nhân vật, dùng `Vé Thiên Cung` để mở thêm lượt.

---

## 6. Hệ thống MMORPG & Điều khiển Di động

- **Đa người chơi thời gian thực**: nhìn thấy nhân vật khác trên cùng khu vực bản đồ, đồng bộ di chuyển/đánh thường/kỹ năng, Tổ đội (tối đa 4 người, đặc biệt cho Phó bản Tru Tiên Kiếm Trận), Chat Thế Giới & Chat Nhóm, cùng đánh Boss với phân phối phần thưởng xác thực từ server.
- **Giao diện Mobile**:
  - Trái dưới: Joystick ảo đa hướng.
  - Phải dưới: cụm nút hình quạt thuận tay cái (Đánh thường ở tâm, 4–5 nút kỹ năng + đổi Pháp Tướng/nạp tiễn bao quanh).
  - Trên cùng: HP, Tài nguyên (Mana / Chiến Ý / Linh Tiễn / Kiếm Ý), EXP, Cấp & Cảnh giới, Lượt Boss (3/3), Túi đồ, Nhiệm vụ, Bản đồ, Cài đặt.
  - Hỗ trợ tự co giãn **ngang (Landscape — ưu tiên chiến đấu)** và **dọc (Portrait — thuận tiện thao tác túi đồ/lò rèn)**.
