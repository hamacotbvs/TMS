import { collection, getDocs } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const db = window.db;
const cacheNamVC = new Map();
let chartVcTrendInstance = null;
let chartVcPieInstance = null;
let daKhoiTaoSuKienVC = false;

// Chuẩn hóa biển số xe để so sánh chính xác
function chuanHoaBienSo(bs) {
    return String(bs || "").trim().toUpperCase().replace(/[\s.-]/g, "");
}

function dinhDangBienSoHienThi(bs) {
    return String(bs || "").trim().toUpperCase();
}

// Trích xuất { year, month (1..12) } từ nhiều định dạng ngày (YYYY-MM-DD, DD/MM/YYYY, Timestamp)
function layThangNamTuBanGhi(item, danhSachTruongNgay) {
    for (const field of danhSachTruongNgay) {
        const val = item?.[field];
        if (!val) continue;

        if (typeof val === "object" && typeof val.toDate === "function") {
            const d = val.toDate();
            return { year: d.getFullYear(), month: d.getMonth() + 1 };
        }

        const str = String(val).trim().split(" ")[0];
        if (/^\d{4}-\d{2}/.test(str)) {
            const parts = str.split("-");
            return { year: Number(parts[0]), month: Number(parts[1]) };
        }
        if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(str)) {
            const parts = str.split("/");
            return { year: Number(parts[2]), month: Number(parts[1]) };
        }
    }
    return null;
}

function dinhDangTienVND(so) {
    return Math.round(Number(so) || 0).toLocaleString("vi-VN") + " đ";
}

function dinhDangSoBang(so) {
    const val = Math.round(Number(so) || 0);
    return val === 0 ? "-" : val.toLocaleString("vi-VN");
}

function khoiTaoBoLocNamVC() {
    const selNam = document.getElementById("bcVcNam");
    if (!selNam || selNam.options.length > 0) return;
    const namHienTai = new Date().getFullYear();
    for (let y = namHienTai + 1; y >= namHienTai - 3; y--) {
        const opt = document.createElement("option");
        opt.value = String(y);
        opt.textContent = `Năm ${y}`;
        if (y === namHienTai) opt.selected = true;
        selNam.appendChild(opt);
    }
}

// Tải toàn bộ dữ liệu liên quan đến vận chuyển theo Năm (có cache để chuyển tháng/xe tức thì)
async function taiDuLieuChiPhiVanChuyenNam(namCanLay, batBuocTaiLai = false) {
    if (!batBuocTaiLai && cacheNamVC.has(namCanLay)) {
        return cacheNamVC.get(namCanLay);
    }

    const loadingEl = document.getElementById("loadingBaoCaoVC");
    if (loadingEl) loadingEl.style.display = "block";

    try {
        const [snapNL, snapEpass, snapBcp, snapChiPhi, snapTuyen, snapXe] = await Promise.all([
            getDocs(collection(db, "NHIENLIEU")),
            getDocs(collection(db, "EPASS")),
            getDocs(collection(db, "BENCAUPHA")),
            getDocs(collection(db, "CHIPHI")),
            getDocs(collection(db, "TUYENDUONG")),
            getDocs(collection(db, "PHUONGTIEN"))
        ]);

        const dsXeMap = new Map();
        snapXe.forEach((docSnap) => {
            const d = docSnap.data();
            const rawBs = d.bienSo || d.bienKiemSoat || docSnap.id;
            const key = chuanHoaBienSo(rawBs);
            if (key) dsXeMap.set(key, dinhDangBienSoHienThi(rawBs));
        });

        const records = [];

        // 1. Nhiên liệu (collection NHIENLIEU)
        snapNL.forEach((docSnap) => {
            const d = docSnap.data();
            const my = layThangNamTuBanGhi(d, ["ngayDo", "ngay", "ngayThangNam"]);
            if (!my || my.year !== namCanLay) return;
            const tien = Number(d.thanhTien || d.tongTien || d.soTien || 0);
            const rawBs = d.bienSo || d.phuongTien || "";
            if (rawBs) dsXeMap.set(chuanHoaBienSo(rawBs), dinhDangBienSoHienThi(rawBs));
            records.push({
                month: my.month,
                bienSoKey: chuanHoaBienSo(rawBs),
                nhom: "nhienLieu",
                soTien: tien
            });
        });

        // 2. ePass (collection EPASS)
        snapEpass.forEach((docSnap) => {
            const d = docSnap.data();
            const my = layThangNamTuBanGhi(d, ["ngayQuaTram", "ngay", "ngayThangNam"]);
            if (!my || my.year !== namCanLay) return;
            const tien = Number(d.soTien || d.phi || d.thanhTien || 0);
            const rawBs = d.bienSo || d.phuongTien || "";
            if (rawBs) dsXeMap.set(chuanHoaBienSo(rawBs), dinhDangBienSoHienThi(rawBs));
            records.push({
                month: my.month,
                bienSoKey: chuanHoaBienSo(rawBs),
                nhom: "phiCauDuong",
                soTien: tien
            });
        });

        // 3. Bến - Cầu - Phà (collection BENCAUPHA)
        snapBcp.forEach((docSnap) => {
            const d = docSnap.data();
            const my = layThangNamTuBanGhi(d, ["ngay", "ngayThangNam"]);
            if (!my || my.year !== namCanLay) return;
            const tien = Number(d.soTien || d.phiBen || d.thanhTien || 0);
            const rawBs = d.bienSo || d.phuongTien || "";
            if (rawBs) dsXeMap.set(chuanHoaBienSo(rawBs), dinhDangBienSoHienThi(rawBs));
            records.push({
                month: my.month,
                bienSoKey: chuanHoaBienSo(rawBs),
                nhom: "phiCauDuong",
                soTien: tien
            });
        });

        // 4. Hạch toán chi phí từ collection CHIPHI (lọc các hạng mục thuộc Vận chuyển / Xe)
        snapChiPhi.forEach((docSnap) => {
            const d = docSnap.data();
            let my = null;
            const rawNam = Number(d.nam);
            const rawThang = Number(d.thang);
            if (rawNam && rawThang >= 1 && rawThang <= 12) {
                my = { year: rawNam, month: rawThang };
            } else {
                my = layThangNamTuBanGhi(d, ["ngayPhatSinh", "ngay", "ngayHachToan", "thangApDung"]);
            }
            if (!my || my.year !== namCanLay) return;

            const hangMuc = String(d.hangMuc || d.noiDung || "").trim();
            const hmLower = hangMuc.toLowerCase();
            const rawBs = d.phuongTien || d.bienSo || "";
            const bsKey = chuanHoaBienSo(rawBs);
            if (rawBs) dsXeMap.set(bsKey, dinhDangBienSoHienThi(rawBs));

            const tien = Number(d.chiPhiGoc ?? d.tongTien ?? d.soTien ?? 0);
            if (tien === 0) return;

            // Nhận diện chi phí vận chuyển dựa theo danh mục ở 10 HOACH TOAN CHI PHI
            const loaiChiPhiLower = String(d.loaiChiPhi || "").toLowerCase();
            const laChiPhiVC =
                loaiChiPhiLower.includes("logistics") ||
                bsKey !== "" ||
                hmLower.includes("tài xế") ||
                hmLower.includes("tx") ||
                hmLower.includes("thuê xe") ||
                hmLower.includes("đăng kiểm") ||
                hmLower.includes("bảo hiểm xe") ||
                hmLower.includes("giám sát hành trình") ||
                hmLower.includes("bảo trì, bảo dưỡng xe") ||
                hmLower.includes("bảo dưỡng xe") ||
                hmLower.includes("sửa chữa xe") ||
                hmLower.includes("nhiên liệu") ||
                hmLower.includes("bot");

            if (!laChiPhiVC) return;

            let nhom = "dangKiemBaoHiem";
            if (hmLower.includes("nhiên liệu") || hmLower.includes("dầu")) {
                nhom = "nhienLieu";
            } else if (hmLower.includes("bot") || hmLower.includes("epass") || hmLower.includes("cầu đường") || hmLower.includes("phà") || hmLower.includes("bến")) {
                nhom = "phiCauDuong";
            } else if (hmLower.includes("thuê xe")) {
                nhom = "thueXe";
            } else if (hmLower.includes("lương") || hmLower.includes("phụ cấp") || hmLower.includes("trích bh") || hmLower.includes("bhxh") || hmLower.includes("tài xế") || hmLower.includes("tx")) {
                nhom = "luongTaiXe";
            } else if (hmLower.includes("bảo trì") || hmLower.includes("bảo dưỡng") || hmLower.includes("sửa chữa") || hmLower.includes("lốp") || hmLower.includes("nhớt")) {
                nhom = "suaChuaXe";
            } else {
                // Đăng kiểm, Bảo hiểm xe, Giám sát hành trình...
                nhom = "dangKiemBaoHiem";
            }

            records.push({
                month: my.month,
                bienSoKey: bsKey,
                nhom,
                soTien: tien
            });
        });

        // 5. Doanh thu & Km vận chuyển từ TUYENDUONG
        const chuyenStats = [];
        const chuyenDaGom = new Set();
        snapTuyen.forEach((docSnap) => {
            const d = docSnap.data();
            const my = layThangNamTuBanGhi(d, ["ngayThangNam", "batDauGiaoHang", "ngayxuatKho"]);
            if (!my || my.year !== namCanLay) return;

            const rawBs = d.bienSo || d.phuongTien || "";
            const bsKey = chuanHoaBienSo(rawBs);
            const doanhThu = Number(d.doanhThu || d.cuocVanChuyen || d.thanhTien || 0);
            const km = Number(d.kmKhachVtracking || d.soKm || 0);

            // Tránh cộng trùng km nếu nhiều đơn chung 1 chuyến trong ngày
            const khoaChuyen = `${my.month}_${bsKey}_${d.ngayThangNam || ""}_${d.chuyen || d.chuyenVtracking || docSnap.id}`;
            const kmTinh = chuyenDaGom.has(khoaChuyen) ? 0 : km;
            chuyenDaGom.add(khoaChuyen);

            chuyenStats.push({
                month: my.month,
                bienSoKey: bsKey,
                doanhThu,
                km: kmTinh
            });
        });

        const ketQua = { records, chuyenStats, dsXeMap };
        cacheNamVC.set(namCanLay, ketQua);
        return ketQua;
    } finally {
        if (loadingEl) loadingEl.style.display = "none";
    }
}

function capNhatDropdownXeVC(dsXeMap) {
    const selXe = document.getElementById("bcVcXe");
    if (!selXe) return;
    const giaTriCu = selXe.value;
    selXe.innerHTML = `<option value="ALL">Tất cả xe (${dsXeMap.size} xe)</option>`;

    Array.from(dsXeMap.entries())
        .sort((a, b) => a[1].localeCompare(b[1]))
        .forEach(([key, label]) => {
            const opt = document.createElement("option");
            opt.value = key;
            opt.textContent = label;
            selXe.appendChild(opt);
        });

    if (giaTriCu && Array.from(selXe.options).some((o) => o.value === giaTriCu)) {
        selXe.value = giaTriCu;
    }
}

function renderGiaoDienBaoCaoVC(duLieuNam) {
    const thangChon = document.getElementById("bcVcThang")?.value || "ALL";
    const xeChon = document.getElementById("bcVcXe")?.value || "ALL";

    const danhMuc = [
        { key: "thueXe", ten: "1. Thuê xe", loai: "DINH_PHI", thang: Array(12).fill(0) },
        { key: "luongTaiXe", ten: "2. Lương, phụ cấp, BHXH Tài xế", loai: "BIEN_PHI", thang: Array(12).fill(0) },
        { key: "dangKiemBaoHiem", ten: "3. Đăng kiểm, bảo hiểm xe", loai: "DINH_PHI", thang: Array(12).fill(0) },
        { key: "suaChuaXe", ten: "4. Bảo trì, sửa chữa", loai: "DINH_PHI", thang: Array(12).fill(0) },
        { key: "nhienLieu", ten: "5. Nhiên liệu", loai: "BIEN_PHI", thang: Array(12).fill(0) },
        { key: "phiCauDuong", ten: "6. Phí cầu đường (ePass/BOT/Phà)", loai: "BIEN_PHI", thang: Array(12).fill(0) }
    ];

    const mapCat = Object.fromEntries(danhMuc.map((c) => [c.key, c]));

    duLieuNam.records.forEach((r) => {
        if (xeChon !== "ALL" && r.bienSoKey !== xeChon) return;
        if (r.month >= 1 && r.month <= 12 && mapCat[r.nhom]) {
            mapCat[r.nhom].thang[r.month - 1] += r.soTien;
        }
    });

    const tongTheoThang = Array(12).fill(0);
    const bienPhiTheoThang = Array(12).fill(0);
    const dinhPhiTheoThang = Array(12).fill(0);

    danhMuc.forEach((c) => {
        for (let i = 0; i < 12; i++) {
            tongTheoThang[i] += c.thang[i];
            if (c.loai === "BIEN_PHI") bienPhiTheoThang[i] += c.thang[i];
            else dinhPhiTheoThang[i] += c.thang[i];
        }
    });

    const dtTheoThang = Array(12).fill(0);
    const kmTheoThang = Array(12).fill(0);
    duLieuNam.chuyenStats.forEach((s) => {
        if (xeChon !== "ALL" && s.bienSoKey !== xeChon) return;
        if (s.month >= 1 && s.month <= 12) {
            dtTheoThang[s.month - 1] += s.doanhThu;
            kmTheoThang[s.month - 1] += s.km;
        }
    });

    // Tính KPI theo tháng đang chọn hoặc cả năm
    let tongCP = 0, tongBP = 0, tongDP = 0, tongDT = 0, tongKm = 0;
    let moTaSoSanh = "Tổng hợp 12 tháng trong năm";

    if (thangChon === "ALL") {
        tongCP = tongTheoThang.reduce((a, b) => a + b, 0);
        tongBP = bienPhiTheoThang.reduce((a, b) => a + b, 0);
        tongDP = dinhPhiTheoThang.reduce((a, b) => a + b, 0);
        tongDT = dtTheoThang.reduce((a, b) => a + b, 0);
        tongKm = kmTheoThang.reduce((a, b) => a + b, 0);
    } else {
        const idx = Number(thangChon) - 1;
        tongCP = tongTheoThang[idx];
        tongBP = bienPhiTheoThang[idx];
        tongDP = dinhPhiTheoThang[idx];
        tongDT = dtTheoThang[idx];
        tongKm = kmTheoThang[idx];

        if (idx > 0 && tongTheoThang[idx - 1] > 0) {
            const pct = (((tongCP - tongTheoThang[idx - 1]) / tongTheoThang[idx - 1]) * 100).toFixed(1);
            moTaSoSanh = `So với Tháng ${idx}: ${Number(pct) > 0 ? "+" : ""}${pct}%`;
        } else {
            moTaSoSanh = `Chi tiết riêng Tháng ${thangChon}`;
        }
    }

    document.getElementById("bcVcKpiTong").textContent = dinhDangTienVND(tongCP);
    document.getElementById("bcVcKpiTongSub").textContent = moTaSoSanh;

    document.getElementById("bcVcKpiBienPhi").textContent = dinhDangTienVND(tongBP);
    document.getElementById("bcVcKpiBienPhiSub").textContent =
        `Chiếm ${tongCP > 0 ? ((tongBP / tongCP) * 100).toFixed(1) : 0}% tổng chi phí`;

    document.getElementById("bcVcKpiDinhPhi").textContent = dinhDangTienVND(tongDP);
    document.getElementById("bcVcKpiDinhPhiSub").textContent =
        `Chiếm ${tongCP > 0 ? ((tongDP / tongCP) * 100).toFixed(1) : 0}% tổng chi phí`;

    const donGiaKm = tongKm > 0 ? Math.round(tongCP / tongKm).toLocaleString("vi-VN") : "0";
    const tyLeDT = tongDT > 0 ? ((tongCP / tongDT) * 100).toFixed(1) : "0.0";
    document.getElementById("bcVcKpiDonGia").textContent = `${donGiaKm} đ/km`;
    document.getElementById("bcVcKpiTyLeDT").textContent =
        `Chiếm ${tyLeDT}% doanh thu (${Math.round(tongKm).toLocaleString("vi-VN")} km)`;

    // Render Bảng Ma Trận 12 tháng
    const tbody = document.getElementById("tbodyBcVcMatrix");
    const tongCaNam = tongTheoThang.reduce((a, b) => a + b, 0);
    const colHighlight = thangChon !== "ALL" ? Number(thangChon) - 1 : -1;

    let html = "";
    danhMuc.forEach((cat) => {
        const sumRow = cat.thang.reduce((a, b) => a + b, 0);
        const tyTrong = tongCaNam > 0 ? ((sumRow / tongCaNam) * 100).toFixed(1) + "%" : "0%";
        html += `<tr><td>${cat.ten}</td>`;
        for (let m = 0; m < 12; m++) {
            const cls = m === colHighlight ? 'class="bc-col-active"' : "";
            html += `<td ${cls}>${dinhDangSoBang(cat.thang[m])}</td>`;
        }
        html += `<td style="font-weight:700;">${dinhDangSoBang(sumRow)}</td><td>${tyTrong}</td></tr>`;
    });

    html += `<tr class="bc-row-total"><td>TỔNG CỘNG CHI PHÍ VẬN CHUYỂN</td>`;
    for (let m = 0; m < 12; m++) {
        const cls = m === colHighlight ? 'class="bc-col-active"' : "";
        html += `<td ${cls}>${dinhDangSoBang(tongTheoThang[m])}</td>`;
    }
    html += `<td>${dinhDangSoBang(tongCaNam)}</td><td>100%</td></tr>`;
    tbody.innerHTML = html;

    // Render Biểu đồ Chart.js
    const labels12Thang = ["T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8", "T9", "T10", "T11", "T12"];
    const bangMau = ["#0082C8", "#f59e0b", "#10b981", "#6366f1", "#ef4444", "#64748b"];

    const ctxTrend = document.getElementById("chartBcVcTrend")?.getContext("2d");
    if (ctxTrend) {
        if (chartVcTrendInstance) chartVcTrendInstance.destroy();
        chartVcTrendInstance = new Chart(ctxTrend, {
            type: "bar",
            data: {
                labels: labels12Thang,
                datasets: danhMuc.map((c, idx) => ({
                    label: c.ten.replace(/^\d+\.\s*/, ""),
                    data: c.thang.map((v) => Math.round(v / 1000000 * 100) / 100), // Triệu đồng
                    backgroundColor: bangMau[idx % bangMau.length]
                }))
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    x: { stacked: true },
                    y: {
                        stacked: true,
                        title: { display: true, text: "Triệu đồng" }
                    }
                },
                plugins: {
                    legend: { position: "bottom", labels: { boxWidth: 11, font: { size: 11 } } },
                    tooltip: {
                        callbacks: {
                            label: (ctx) => `${ctx.dataset.label}: ${ctx.parsed.y.toLocaleString("vi-VN")} tr.đ`
                        }
                    }
                }
            }
        });
    }

    const titlePie = document.getElementById("titleChartBcVcPie");
    if (titlePie) {
        titlePie.textContent =
            thangChon === "ALL"
                ? "Cơ cấu Chi phí Vận chuyển (Cả năm)"
                : `Cơ cấu Chi phí Vận chuyển (Tháng ${thangChon})`;
    }

    const pieValues = danhMuc.map((c) =>
        thangChon === "ALL" ? c.thang.reduce((a, b) => a + b, 0) : c.thang[Number(thangChon) - 1]
    );

    const ctxPie = document.getElementById("chartBcVcPie")?.getContext("2d");
    if (ctxPie) {
        if (chartVcPieInstance) chartVcPieInstance.destroy();
        chartVcPieInstance = new Chart(ctxPie, {
            type: "doughnut",
            data: {
                labels: danhMuc.map((c) => c.ten.replace(/^\d+\.\s*/, "")),
                datasets: [{ data: pieValues, backgroundColor: bangMau }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { position: "bottom", labels: { boxWidth: 11, font: { size: 11 } } },
                    tooltip: {
                        callbacks: {
                            label: (ctx) => `${ctx.label}: ${dinhDangTienVND(ctx.parsed)}`
                        }
                    }
                }
            }
        });
    }
}

window.khoiChayBaoCaoVanChuyen = async function (batBuocTaiLai = false) {
    khoiTaoBoLocNamVC();

    if (!daKhoiTaoSuKienVC) {
        document.getElementById("bcVcNam")?.addEventListener("change", () => window.khoiChayBaoCaoVanChuyen(false));
        document.getElementById("bcVcThang")?.addEventListener("change", () => {
            const nam = Number(document.getElementById("bcVcNam")?.value || new Date().getFullYear());
            if (cacheNamVC.has(nam)) renderGiaoDienBaoCaoVC(cacheNamVC.get(nam));
        });
        document.getElementById("bcVcXe")?.addEventListener("change", () => {
            const nam = Number(document.getElementById("bcVcNam")?.value || new Date().getFullYear());
            if (cacheNamVC.has(nam)) renderGiaoDienBaoCaoVC(cacheNamVC.get(nam));
        });
        document.getElementById("btnTaiBaoCaoVC")?.addEventListener("click", () => window.khoiChayBaoCaoVanChuyen(true));
        daKhoiTaoSuKienVC = true;
    }

    const nam = Number(document.getElementById("bcVcNam")?.value || new Date().getFullYear());
    const duLieu = await taiDuLieuChiPhiVanChuyenNam(nam, batBuocTaiLai);
    capNhatDropdownXeVC(duLieu.dsXeMap);
    renderGiaoDienBaoCaoVC(duLieu);
};

