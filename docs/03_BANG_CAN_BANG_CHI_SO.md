# Bảng Cân Bằng Chỉ Số & Công Thức Toán Học — **PHIÊU LƯU KÌ ẢO**

> Nguồn chuẩn gốc: `Cap_va_chi_so_9999lv.xlsx` (4 sheet: `Cấu hình`, `Chỉ số`, `Ma trận`, `Mô phỏng`). Toàn bộ 9.999 cấp đã được trích xuất đầy đủ vào [`levels_9999.json`](../shared/balance/levels_9999.json) và kiểm chứng bằng `BigInteger` với **0 sai lệch**.

---

## 1. Tham số Gốc (`Cấu hình` sheet)

| Tham số | Giá trị gốc Excel | Dạng phân số chính xác | Ghi chú |
|---|---:|---:|---|
| Cấp độ tối đa | `9.999` | — | Giới hạn cứng server |
| Công cơ bản mỗi cấp (`B4`) | `10` | `10 / 1` | Nhân với cấp độ |
| Hệ số nhân công mỗi đại cảnh giới (`B5`) | `1,6` | `8 / 5` | Lũy thừa `(STT đại cảnh giới - 1)` |
| Hệ số Máu = Công × (`B6`) | `12` | `12 / 1` | Nhân sau khi làm tròn Công |
| Hệ số tiểu cảnh giới (`B7`) | `0,85` | `17 / 20` | **Chỉ áp dụng khi cùng đại cảnh giới** |
| Hệ số áp chế đại cảnh giới (`B8`) | `4` | `4 / 1` | Không giới hạn số bậc |

---

## 2. Bảng 14 Đại Cảnh Giới (Đầu & Cuối Mốc Cấp theo `Chỉ số`)

| STT | Đại cảnh giới | Giới | Cấp từ – đến | Công (cấp đầu) | Máu (cấp đầu) | Công (cấp cuối) | Máu (cấp cuối) | Tiểu cảnh giới |
|---:|---|---|---|---:|---:|---:|---:|---|
| 1 | Luyện Khí | Hạ | 1 – 13 | 10 | 120 | 130 | 1.560 | Tầng 1 – Tầng 13 |
| 2 | Trúc Cơ | Hạ | 14 – 50 | 224 | 2.688 | 800 | 9.600 | Sơ kỳ / Trung kỳ / Hậu kỳ / Đại viên mãn |
| 3 | Kết Đan | Hạ | 51 – 120 | 1.306 | 15.672 | 3.072 | 36.864 | Sơ kỳ / Trung kỳ / Hậu kỳ / Đại viên mãn |
| 4 | Nguyên Anh | Hạ | 121 – 250 | 4.956 | 59.472 | 10.240 | 122.880 | Sơ kỳ / Trung kỳ / Hậu kỳ / Đại viên mãn |
| 5 | Hóa Thần | Hạ | 251 – 450 | 16.450 | 197.400 | 29.491 | 353.892 | Sơ kỳ / Trung kỳ / Hậu kỳ / Đại viên mãn |
| 6 | Luyện Hư | Hạ | 451 – 750 | 47.291 | 567.492 | 78.643 | 943.716 | Sơ kỳ / Trung kỳ / Hậu kỳ / Đại viên mãn |
| 7 | Hợp Thể | Hạ | 751 – 1.200 | 125.997 | 1.511.964 | 201.327 | 2.415.924 | Sơ kỳ / Trung kỳ / Hậu kỳ / Đại viên mãn |
| 8 | Đại Thừa | Hạ | 1.201 – 1.900 | 322.390 | 3.868.680 | 510.027 | 6.120.324 | Sơ kỳ / Trung kỳ / Hậu kỳ / Đại viên mãn |
| 9 | Độ Kiếp | Hạ | 1.901 – 2.800 | 816.471 | 9.797.652 | 1.202.591 | 14.431.092 | Sơ kỳ / Trung kỳ / Hậu kỳ / Đại viên mãn |
| 10 | Chân Tiên | Tiên | 2.801 – 4.000 | 1.924.832 | 23.097.984 | 2.748.779 | 32.985.348 | Sơ kỳ / Trung kỳ / Hậu kỳ / Đỉnh phong |
| 11 | Kim Tiên | Tiên | 4.001 – 5.400 | 4.399.146 | 52.789.752 | 5.937.362 | 71.248.344 | Sơ kỳ / Trung kỳ / Hậu kỳ / Đỉnh phong |
| 12 | Thái Ất Ngọc Tiên | Tiên | 5.401 – 7.000 | 9.501.539 | 114.018.468 | 12.314.529 | 147.774.348 | Sơ kỳ / Trung kỳ / Hậu kỳ / Đỉnh phong |
| 13 | Đại La Kim Tiên | Tiên | 7.001 – 8.500 | 19.706.036 | 236.472.432 | 23.925.943 | 287.111.316 | Sơ kỳ / Trung kỳ / Hậu kỳ / Đỉnh phong |
| 14 | Đạo Tổ | Tiên | 8.501 – 9.999 | 38.285.759 | 459.429.108 | 45.031.493 | 540.377.916 | Sơ kỳ / Trung kỳ / Hậu kỳ / Đỉnh phong |

---

## 3. Công thức & Xử lý `BigInt` An Toàn Tuyệt Đối

### 3.1. Công thức chuẩn Excel
- **Công**: $\text{ROUND}\!\left(10 \times \text{Cấp} \times \left(\frac{8}{5}\right)^{r - 1},\, 0\right)$
- **Máu**: $\text{Công} \times 12$
- **Sát thương**:
  $$\text{Sát thương} = \max\!\left(1,\; \text{ROUND}\!\left(\text{Công}_{\text{đánh}} \times \text{HệSốChiêu} \times 4^{\Delta_{\text{đại\_hiệu\_lực}}} \times \left(\frac{17}{20}\right)^{\Delta_{\text{tiểu}}},\; 0\right)\right)$$
  Trong đó:
  - $\Delta_{\text{đại}} = r_{\text{đánh}} - r_{\text{mục tiêu}}$; nếu chiêu là `Tuyệt Tiên Diệt Thế` và $\Delta_{\text{đại}} < 0$ thì $\Delta_{\text{đại\_hiệu\_lực}} = \Delta_{\text{đại}} + 1$.
  - $\Delta_{\text{tiểu}} = s_{\text{mục tiêu}} - s_{\text{đánh}}$ nếu $r_{\text{đánh}} = r_{\text{mục tiêu}}$, ngược lại hệ số tiểu cảnh giới $= 1$.

### 3.2. Lý do bắt buộc dùng `BigInt` ở Backend
- Số nguyên an toàn tối đa của JavaScript `number` là `Number.MAX_SAFE_INTEGER = 9.007.199.254.740.991` ($\approx 9 \times 10^{15}$).
- Khi `Đạo Tổ` (cấp 9.999, Công `45.031.493`) đánh `Luyện Khí` (chênh $+13$ bậc, hệ số $4^{13} = 67.108.864$) với chiêu $1000\%$:
  - Giá trị chính xác là **`30.220.123.394.539.520`** ($\approx 3{,}02 \times 10^{16} > 2^{53} - 1$).
  - Nếu tính bằng `number`, JavaScript sẽ mất độ chính xác ở các chữ số cuối!
- Giải pháp trong [`combatMath.ts`](../shared/balance/combatMath.ts): quy đổi toàn bộ lũy thừa phân số $(8/5)^{r-1}$, $(17/20)^{\Delta}$, $4^{\Delta}$ và `skillCoeffBps` sang tử số/mẫu số `BigInt`, thực hiện phép chia nguyên `roundDivHalfUp` (làm tròn `>= 0.5` lên) và truyền xuống client dưới dạng `string`.

---

## 4. Ca Kiểm Chứng từ Sheet `Mô phỏng`

- **Input**: Người đánh Cấp `1.000` (Hợp Thể — tiểu cảnh giới 3) đánh Mục tiêu Cấp `1.500` (Đại Thừa — tiểu cảnh giới 2), Hệ số chiêu `3` (300%), Bỏ qua 1 bậc: `Không`.
- **Output chính xác**:
  - Công người đánh: `167.772`
  - Máu mục tiêu: `4.831.836`
  - Hệ số áp chế: $4^{-1} = 0{,}25$
  - Sát thương mỗi đòn: `125.829`
  - Số đòn hạ mục tiêu: `39` (`Cân bằng`)
- Nếu bật `Tuyệt Tiên Diệt Thế` (bỏ qua 1 bậc): $\Delta_{\text{hiệu\_lực}} = 0 \Rightarrow$ sát thương `503.316`, hạ trong `10` đòn (`Cân bằng`).

---

## 5. Bảng Đề Xuất Bổ Sung `[Đề xuất]` (Phần Excel chưa quy định)

> Các giá trị dưới đây được tách rõ khỏi chỉ số Excel gốc để dễ tinh chỉnh trong JSON mà không ảnh hưởng công thức nền:

1. **EXP cần lên cấp $L \to L+1$**:
   $$\text{EXP}(L) = \left\lfloor 100 \times L^{1{,}5} \times 1{,}25^{\,r(L)-1} \right\rfloor$$
   *(Ví dụ: Cấp 1→2 cần 100 EXP; Cấp 13→14 cần ~4.687 EXP; lưu ở backend bằng `BigInt`).*
2. **EXP rơi từ Quái / Tinh Anh / Boss**:
   - Quái thường ngang cấp: ~8–12% EXP cấp đó (hạ ~8–12 con lên 1 cấp ở đầu game).
   - Quái tinh anh: x3 quái thường.
   - Boss khu vực: x12 quái thường + nguyên liệu chắc chắn.
3. **Thang phẩm cấp vũ khí theo Cảnh Giới**: Giữ nguyên chỉ số cơ bản 100% Excel; chỉ số cộng thêm từ Vũ khí/Giáp (Cấp 1–5, 0–5 sao) nhân với hệ số phẩm cấp cảnh giới (`Linh Khí` x1 → `Bảo Khí` x10 → `Tiên Khí` x100 → `Thần Khí` theo bậc đại cảnh giới) hoặc cộng riêng theo tỷ lệ % Công cơ bản để vũ khí luôn giữ giá trị ở cấp cao.
