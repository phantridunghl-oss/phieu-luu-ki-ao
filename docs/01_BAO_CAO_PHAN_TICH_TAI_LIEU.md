# Báo cáo Phân tích Tài liệu Thiết kế — **PHIÊU LƯU KÌ ẢO**

> Tài liệu này tổng hợp kết quả đọc, đối chiếu và trích xuất toàn bộ **13 file gốc** (1 file Excel + 12 file Word) trong thư mục nguồn, liệt kê đầy đủ tính năng, tài sản hình ảnh, đồng thời chỉ rõ các điểm thiếu hoặc mâu thuẫn kèm phương án đề xuất (không tự ý sửa thiết kế gốc).

---

## 1. Kiểm kê chi tiết 13 tài liệu gốc

| # | Tên file gốc | Nội dung chính | Dữ liệu / Hình ảnh trích xuất |
|---|---|---|---|
| 1 | `Cap_va_chi_so_9999lv.xlsx` | 4 sheet: `Mô phỏng`, `Chỉ số` (9.999 cấp), `Ma trận` (14×14), `Cấu hình` | Đã xuất thành `balance_config.json`, `levels_9999.json` (đủ 9.999 cấp), `suppression_matrix.json`, `simulation_cases.json` |
| 2 | `Nhu_Y_Kim_Co_Bong.docx` | Thiết kế Như Ý Kim Cô Bổng (2 Pháp Tướng, 6 kỹ năng, nội tại, Giáp Tề Thiên 4 món, 5 cấp + 5 sao + Phúc Duyên) | 3 ảnh PNG (mô hình gậy, 5 cấp ngoại hình, hiệu ứng 6 kỹ năng) |
| 3 | `Quai va Boss nang cap kim co.docx` | 6 quái/tinh anh + 3 Boss Tây Du, bảng tổng hợp nguyên liệu cấp 5, tỉ lệ rơi, 22 ảnh mô hình & hiệu ứng | 22 ảnh JPG (6 quái, 3 boss, 13 hiệu ứng) |
| 4 | `No_Lien_Chau.docx` | Thiết kế Nỏ Liên Châu (thanh 8 Linh Tiễn, 6 kỹ năng, nội tại Cao Lỗ Truyền Thừa, đề xuất 5 cấp ngoại hình) | 3 ảnh PNG (mô hình top-down, 5 cấp nỏ, hiệu ứng 6 kỹ năng) |
| 5 | `No_Lien_Chau boss va vat pham.docx` | Tài liệu ảnh 7 trang: danh sách quái/boss tuyến Nỏ Liên Châu, bảng 6 nguyên liệu, mô hình Thiết Giáp Binh, Cơ Quan Khôi Lỗi, Tà Ảnh Tướng Quân, 3 Boss, bản đồ Cổ Loa & Trang 7 phần Tứ Kiếm | 7 ảnh PNG (`nlc_boss_page1.png` – `nlc_boss_page7.png`) |
| 6 | `tru_tien_tu_kiem.docx` | Thiết kế Tru Tiên Tứ Kiếm (4 kiếm, 4 nội tại, 8 chủ động, 4 tuyệt chiêu, Tru Tiên Kiếm Trận, 5 chương nhiệm vụ) | 2 ảnh PNG (4 thanh kiếm, 12 hiệu ứng kỹ năng) |
| 7 | `Tru_Tien_Tu_Kiem boss va vat pham .docx` *(lưu ý có khoảng trắng cuối tên file)* | Tài liệu ảnh 6 trang (tiếp nối trang 8–13): Boss Tru Tiên Kiếm Linh, bảng 6 nguyên liệu Tứ Kiếm, 4 Boss chương, VFX 4 Boss, bản đồ 4 chương & quy tắc rơi chung | 6 ảnh PNG (`tttk_boss_page1.png` – `tttk_boss_page6.png`) |
| 8 | `Quai va boss_No_Lien_Chau_va_Tru_Tien_Tu_Kiem.docx` | File gộp 13 trang từ file #5 (7 ảnh) và file #7 (6 ảnh) | 13 ảnh PNG trùng byte hoàn toàn với #5 + #7 (đã khử trùng trong `asset_manifest.json`) |
| 9 | `UI Icon 1.docx` | Trang 1–6: Icon 7 nguyên liệu Kim Cô + Vé Thiên Cung, Icon 2 Pháp Tướng + 4 kỹ năng, bố cục UI Sảnh Chờ / Lò Rèn / cụm nút phải | 3 ảnh PNG trong `extracted/ui/` |
| 10 | `UI Icon 2.docx` | Trang 7–10: Bản đồ Thiên Cung (Sảnh chờ không rương) & Hoa Quả Sơn | 2 ảnh PNG trong `extracted/maps/` |
| 11 | `UI Icon 3.docx` | Trang 11–14: Bản đồ Hỏa Diệm Sơn & Hắc Phong Sơn | 2 ảnh PNG trong `extracted/maps/` |
| 12 | `UI Icon 4.docx` | Trang 15–20: Bản đồ Lưu Sa Hà, Đông Hải, Kim Sí Lĩnh | 3 ảnh PNG trong `extracted/maps/` |
| 13 | `UI Icon 5.docx` | Trang 21–22: 3 Đấu trường Boss (Đỉnh Hắc Phong Đài, Vân Đỉnh Kim Sí Đài, Long Cung Bảo Điện) | 3 ảnh PNG trong `extracted/arenas/` |

---

## 2. Danh sách tính năng tổng hợp từ tài liệu

1. **Hệ thống Cấp độ & 14 Đại Cảnh Giới (1–9.999)**:
   - Hạ Giới (1–9): Luyện Khí (Tầng 1–13), Trúc Cơ, Kết Đan, Nguyên Anh, Hóa Thần, Luyện Hư, Hợp Thể, Đại Thừa, Độ Kiếp (`Sơ kỳ`, `Trung kỳ`, `Hậu kỳ`, `Đại viên mãn`).
   - Tiên Giới (10–14): Chân Tiên, Kim Tiên, Thái Ất Ngọc Tiên, Đại La Kim Tiên, Đạo Tổ (`Sơ kỳ`, `Trung kỳ`, `Hậu kỳ`, `Đỉnh phong`).
   - Áp chế đại cảnh giới $4^{\Delta}$, tiểu cảnh giới $0{,}85^{\Delta_{sub}}$ (khi cùng đại cảnh giới), `Tuyệt Tiên Diệt Thế` bỏ qua 1 bậc áp chế khi đánh vượt cấp.
2. **Hệ thống 3 Tuyến Vũ Khí & Giáp**:
   - **Như Ý Kim Cô Bổng**: 2 Pháp Tướng (Tiểu Tướng / Đại Tướng), 6 kỹ năng, nội tại `Tề Thiên Chiến Ý` (tích 100 điểm vào `Bạo Thể` 6s/8s), bộ giáp `Tề Thiên Hoàng Kim Bộ` 4 món (hiệu ứng bộ 2/4, hiệu ứng riêng mở ở Cấp 3), 5 cấp rèn + 5 sao/cấp (+4%/sao) + Phúc Duyên (tối đa 100 điểm bảo hiểm, thất bại mất 50% nguyên liệu không tụt cấp).
   - **Nỏ Liên Châu**: 5 cấp ngoại hình (Mộc Nỏ → Thanh Ngọc → Bích Ngọc → Linh Ngọc → Thần Nỏ Cao Lỗ), thanh tài nguyên `Linh Tiễn` 0–8 viên (nạp lại 2s khi hết), 6 kỹ năng, nội tại `Cao Lỗ Truyền Thừa`.
   - **Tru Tiên Tứ Kiếm**: 4 thanh kiếm (Tru Tiên, Lục Tiên, Hãm Tiên, Tuyệt Tiên) mở qua 4 chương nhiệm vụ + chương cuối hợp trận 4 người (`Tru Tiên Kiếm Trận`), 3 phẩm cấp theo cảnh giới chủ nhân (`Linh Khí → Bảo Khí → Tiên Khí`).
3. **Bản đồ, Quái, Tinh Anh, Boss & Quy tắc Rơi**:
   - 7 bản đồ cốt lõi + 3 đấu trường Boss tuyến Kim Cô; mở rộng 5 khu Nỏ Liên Châu và 5 chương Tru Tiên Tứ Kiếm.
   - Rơi nguyên liệu: Quái thường 25–35%; Tinh anh 60% (1–2 món); Boss 100% nguyên liệu chính, giới hạn 3 lượt/ngày (thêm lượt bằng `Vé Thiên Cung`), ghép 10 mảnh hiếm = 1 nguyên liệu hoàn chỉnh, thưởng +10% nguyên liệu nếu hạ bằng đúng kỹ năng khắc chế mà không trúng đòn.
4. **Hệ thống MMORPG & Lưu trữ đám mây**:
   - Auth email Supabase (đăng ký, đăng nhập, xác minh email, quên/đổi mật khẩu, khôi phục phiên).
   - Server Colyseus có thẩm quyền (BigInt), đồng bộ vị trí/hoạt ảnh/chiến đấu/chat/tổ đội/đánh Boss nhiều người, tự động lưu Supabase + chống gian lận & nhân bản vật phẩm.

---

## 3. Các điểm thiếu, mâu thuẫn & phương án đề xuất

| # | Vấn đề phát hiện | Chi tiết giữa các nguồn | Phương án đề xuất (chờ xác nhận nếu muốn đổi) |
|---|---|---|---|
| 1 | **Mâu thuẫn công thức tiểu cảnh giới** | Master Prompt ghi: `0,85^(tiểu cảnh giới người đánh − tiểu cảnh giới mục tiêu)` (nếu hiểu theo nghĩa đen sẽ làm người tiểu cảnh giới cao đánh **yếu hơn** người tiểu cảnh giới thấp!). Trong khi `Cap_va_chi_so_9999lv.xlsx` sheet `Mô phỏng` cell `B19` ghi chính xác: `=IF(B10=B11,'Cấu hình'!$B$7^(B15-B14),1)` và `Cấu hình` `C7` ghi rõ: *"Chỉ áp dụng khi cùng đại cảnh giới: thấp hơn 1 tiểu cảnh giới × 0,85, cao hơn 1 tiểu cảnh giới ÷ 0,85"*. | **Tuân thủ tuyệt đối công thức Excel (`B15 - B14` và chỉ áp dụng khi cùng đại cảnh giới)** để giữ đúng logic cấp cao hơn mạnh hơn. |
| 2 | **Thiếu bảng EXP & điều kiện Đột Phá** | Excel có 9.999 cấp nhưng không có cột `EXP cần lên cấp` và không định nghĩa vật phẩm/thử thách đột phá giữa 14 đại cảnh giới. | Đề xuất công thức EXP theo hàm đa thức + hệ số cảnh giới lưu trong JSON (`exp_table.json`), kèm thử thách đột phá (Lôi Kiếp / Tâm Ma / Phó bản nhỏ) khi chạm mốc cuối mỗi đại cảnh giới. |
| 3 | **Thiếu hệ số % chiêu thức, Hồi chiêu, Mana chi tiết** | `Nhu_Y_Kim_Co_Bong.docx` ghi hồi chiêu nhưng ghi chung `Tiêu hao: Mana` và chưa ghi % sát thương từng kỹ năng. `No_Lien_Chau.docx` chưa có bảng chỉ số cấp 1–5 (chỉ có 5 cấp ngoại hình). `tru_tien_tu_kiem.docx` chưa có số giây hồi chiêu và lượng Mana. | Giữ nguyên toàn bộ mô tả cơ chế gốc; bổ sung bộ số khởi điểm gắn cờ `"proposed": true` trong `shared/configs/weapons.json` để có thể chạy chơi và tinh chỉnh qua cân bằng. |
| 4 | **Chênh lệch thang chỉ số Trang bị (100–750) vs Công cơ bản (10 → 45.031.493)** | Chỉ số cộng thẳng của Kim Cô Cấp 5 là `+750 Công / +7.500 Máu`, rất lớn ở Luyện Khí (10 Công) nhưng gần như bằng 0 ở Tiên Giới (hàng triệu Công). | Giữ Công/Máu cơ bản của nhân vật khớp 100% Excel; áp dụng cơ chế mở rộng từ `tru_tien_tu_kiem.docx` (**phẩm cấp trang bị tăng theo cảnh giới chủ nhân: Linh Khí → Bảo Khí → Tiên Khí**) hoặc quy đổi chỉ số vũ khí làm cộng thêm tách biệt sau công thức cơ bản. |
| 5 | **Phạm vi khu vực giữa Master Prompt và 2 tài liệu Nỏ/Tứ Kiếm** | Mục 7 Master Prompt liệt kê 7 khu vực Tây Du + 3 đấu trường Boss; trong khi tài liệu tải lên bổ sung 5 khu/3 Boss tuyến Nỏ Liên Châu và 5 chương/5 Boss tuyến Tứ Kiếm. | Giai đoạn 4–5 ưu tiên dựng **chơi hoàn chỉnh** 7 khu vực + 3 đấu trường Boss Tây Du trước (đủ asset bản đồ riêng); đồng thời đưa sẵn toàn bộ tuyến Nỏ & Tứ Kiếm vào JSON để mở rộng ở các bản đồ/phó bản kế tiếp. |
| 6 | **Phong cách đồ họa 2D Pixel Art vs Ảnh Vector hình khối** | Mục 3 nêu *Đồ họa 2D Pixel Art*, nhưng toàn bộ 56 ảnh thiết kế người dùng tải lên (`UI Icon 1–5`, `Quai va Boss...`) là **2D vector hình khối phẳng sắc nét**. | Tận dụng trực tiếp 56 ảnh thiết kế gốc cho bản đồ, đấu trường, icon UI và tham chiếu quái/boss để đảm bảo đồng nhất thẩm mỹ với tài liệu (hoặc chuyển sang sprite pixel nếu người dùng muốn vẽ lại). |
| 7 | **Môi trường phát triển trên máy hiện tại** | Máy hiện chưa cài `node`, `npm`, `git`, `gh`, `python`. | Đề nghị người dùng cho phép cài **Node.js LTS** & **Git** qua `winget` khi bắt đầu Giai đoạn 2, và chuẩn bị thông tin **Supabase Project** (Giai đoạn 7) + **GitHub repo** (Giai đoạn 10). |
