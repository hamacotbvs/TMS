import { collection, getDocs } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const db = window.db;
const cacheNamKho = new Map();
let chartKhoTrendInstance = null;
let chartKhoPieInstance = null;
let daKhoiTaoSuKienKho = false;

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

function khoiTaoBoLocNamKho() {
    const selNam = document.getElementById("bcKhoNam");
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

async function taiDuLieuChiPhiKhoNam(namCanLay, batBuocTaiLai = false) {
    if (!batBuocTaiLai && cacheNamKho.has(namCanLay)) {
        return cacheNamKho.get(namCanLay);
    }

    const loadingEl = document.getElementById("loadingBaoCaoKho");
    if (loadingEl) loadingEl.style.display = "block";

    try {
        const [snapChiPhi, snapTuyen] = await Promise.all([
            getDocs(collection(db, "CHIPHI")),
            getDocs(collection(db, "TUYENDUONG"))
        ]);

        const records = [];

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

            const loaiChiPhi = String(d.loaiChiPhi || "").trim().toLowerCase();
            const hangMuc = String(d.hangMuc || d.noiDung || "").trim();
            const hmLower = hangMuc.toLowerCase();
            const phuongTien = String(d.phuongTien || d.bienSo || "").trim();

            // Loại trừ các chi phí thuần của đội xe/tài xế (đã nằm bên Báo cáo Vận chuyển)
            const laChiPhiXe =
                phuongTien !== "" ||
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

            if (loaiChiPhi.includes("logistics") || laChiPhiXe) return;

            const tongTien = Number(d.chiPhiGoc ?? d.tongTien ?? d.soTien ?? 0);
            const tienSon = Number(d.tienSon ?? tongTien * 0.5);
            const tienTBVS = Number(d.tienTBVS ?? tongTien - tienSon);

            if (tongTien === 0) return;

            let nhom = "chiPhiKhac";
            if (hmLower.includes("bốc xếp") || hmLower.includes("bx")) {
                nhom = "bocXep";
            } else if (
                hmLower.includes("lương") ||
                hmLower.includes("thủ kho") ||
                hmLower.includes("giao nhận") ||
                hmLower.includes("gn") ||
                hmLower.includes("trích bh") ||
                hmLower.includes("nhân sự")
            ) {
                nhom = "luongKho";
            } else if (hmLower.includes("thuê mặt bằng") || hmLower.includes("mặt bằng") || hmLower.includes("khấu hao kho")) {
                nhom = "matBang";
            } else if (
                hmLower.includes("điện") ||
                hmLower.includes("nước") ||
                hmLower.includes("internet") ||
                hmLower.includes("vpp") ||
                hmLower.includes("văn phòng phẩm") ||
                hmLower.includes("sinh hoạt")
                hmLower.includes("sinh hoạt") ||
                hmLower.includes("tiện ích")
                nhom = "dienNuocVpp";
            } else if (
                hmLower.includes("xe nâng") ||
                hmLower.includes("pallet") ||
                hmLower.includes("bảo trì") ||
                hmLower.includes("sửa chữa") ||
                hmLower.includes("vật tư") ||
                hmLower.includes("camera")
            ) {
                nhom = "vatTuBaoTri";
            }

            records.push({
                month: my.month,
                nhom,
                tongTien,
                tienSon,
                tienTBVS
            });
        });

        // Sản lượng hàng xuất kho (tấn) từ TUYENDUONG để tính định mức chi phí kho/tấn
        const sanLuongStats = [];
        snapTuyen.forEach((docSnap) => {
            const d = docSnap.data();
            const my = layThangNamTuBanGhi(d, ["ngayThangNam", "ngayxuatKho", "batDauGiaoHang"]);
            if (!my || my.year !== namCanLay) return;

            const trongLuongKg = Number(d.tongTrongLuong || d.trongLuong || 0);
            const nganh = String(d.nganhHang || d.nganh || "").toUpperCase();
            sanLuongStats.push({
                month: my.month,
                tan: trongLuongKg / 1000,
                nganh
            });
        });

        const ketQua = { records, sanLuongStats };
        cacheNamKho.set(namCanLay, ketQua);
        return ketQua;
    } finally {
        if (loadingEl) loadingEl.style.display = "none";
    }
}

function renderGiaoDienBaoCaoKho(duLieuNam) {
    const thangChon = document.getElementById("bcKhoThang")?.value || "ALL";
    const nganhChon = document.getElementById("bcKhoNganh")?.value || "ALL";

    const danhMuc = [
        { key: "luongKho", ten: "1. Lương Thủ kho, GN & Trích BH", loai: "NHAN_SU", thang: Array(12).fill(0) },
        { key: "bocXep", ten: "2. Chi phí Bốc xếp hàng hóa", loai: "NHAN_SU", thang: Array(12).fill(0) },
        { key: "matBang", ten: "3. Thuê mặt bằng / Khấu hao Kho", loai: "VAN_HANH", thang: Array(12).fill(0) },
        { key: "dienNuocVpp", ten: "4. Điện, Nước, Internet, VPP", loai: "VAN_HANH", thang: Array(12).fill(0) },
        { key: "vatTuBaoTri", ten: "5. Xe nâng, Vật tư & Bảo trì Kho", loai: "VAN_HANH", thang: Array(12).fill(0) },
        { key: "chiPhiKhac", ten: "6. Chi phí quản lý & Khác tại Kho", loai: "VAN_HANH", thang: Array(12).fill(0) }
    ];

    const mapCat = Object.fromEntries(danhMuc.map((c) => [c.key, c]));

    duLieuNam.records.forEach((r) => {
        if (r.month < 1 || r.month > 12 || !mapCat[r.nhom]) return;
        let tien = r.tongTien;
        if (nganhChon === "SON") tien = r.tienSon;
        else if (nganhChon === "TBVS") tien = r.tienTBVS;

        mapCat[r.nhom].thang[r.month - 1] += tien;
    });

    const tongTheoThang = Array(12).fill(0);
    const nhanSuTheoThang = Array(12).fill(0);
    const vanHanhTheoThang = Array(12).fill(0);

    danhMuc.forEach((c) => {
        for (let i = 0; i < 12; i++) {
            tongTheoThang[i] += c.thang[i];
            if (c.loai === "NHAN_SU") nhanSuTheoThang[i] += c.thang[i];
            else vanHanhTheoThang[i] += c.thang[i];
        }
    });

    const slTheoThang = Array(12).fill(0);
    duLieuNam.sanLuongStats.forEach((s) => {
        if (s.month < 1 || s.month > 12) return;
        if (nganhChon === "SON" && !s.nganh.includes("SƠN") && !s.nganh.includes("SON")) return;
        if (nganhChon === "TBVS" && !s.nganh.includes("TBVS")) return;
        slTheoThang[s.month - 1] += s.tan;
    });

    let tongCP = 0, tongNS = 0, tongVH = 0, tongTan = 0;
    let moTaSoSanh = "Tổng hợp 12 tháng trong năm";

    if (thangChon === "ALL") {
        tongCP = tongTheoThang.reduce((a, b) => a + b, 0);
        tongNS = nhanSuTheoThang.reduce((a, b) => a + b, 0);
        tongVH = vanHanhTheoThang.reduce((a, b) => a + b, 0);
        tongTan = slTheoThang.reduce((a, b) => a + b, 0);
    } else {
        const idx = Number(thangChon) - 1;
        tongCP = tongTheoThang[idx];
        tongNS = nhanSuTheoThang[idx];
        tongVH = vanHanhTheoThang[idx];
        tongTan = slTheoThang[idx];

        if (idx > 0 && tongTheoThang[idx - 1] > 0) {
            const pct = (((tongCP - tongTheoThang[idx - 1]) / tongTheoThang[idx - 1]) * 100).toFixed(1);
            moTaSoSanh = `So với Tháng ${idx}: ${Number(pct) > 0 ? "+" : ""}${pct}%`;
        } else {
            moTaSoSanh = `Chi tiết riêng Tháng ${thangChon}`;
        }
    }

    document.getElementById("bcKhoKpiTong").textContent = dinhDangTienVND(tongCP);
    document.getElementById("bcKhoKpiTongSub").textContent = moTaSoSanh;

    document.getElementById("bcKhoKpiNhanSu").textContent = dinhDangTienVND(tongNS);
    document.getElementById("bcKhoKpiNhanSuSub").textContent =
        `Chiếm ${tongCP > 0 ? ((tongNS / tongCP) * 100).toFixed(1) : 0}% tổng chi phí`;

    document.getElementById("bcKhoKpiVanHanh").textContent = dinhDangTienVND(tongVH);
    document.getElementById("bcKhoKpiVanHanhSub").textContent =
        `Chiếm ${tongCP > 0 ? ((tongVH / tongCP) * 100).toFixed(1) : 0}% tổng chi phí`;

    const donGiaTan = tongTan > 0 ? Math.round(tongCP / tongTan).toLocaleString("vi-VN") : "0";
    document.getElementById("bcKhoKpiDonGia").textContent = `${donGiaTan} đ/tấn`;
    document.getElementById("bcKhoKpiSanLuong").textContent =
        `Tổng SL xuất kho: ${tongTan.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} tấn`;

    // Render Bảng Ma Trận 12 tháng
    const tbody = document.getElementById("tbodyBcKhoMatrix");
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

    html += `<tr class="bc-row-total"><td>TỔNG CỘNG CHI PHÍ KHO</td>`;
    for (let m = 0; m < 12; m++) {
        const cls = m === colHighlight ? 'class="bc-col-active"' : "";
        html += `<td ${cls}>${dinhDangSoBang(tongTheoThang[m])}</td>`;
    }
    html += `<td>${dinhDangSoBang(tongCaNam)}</td><td>100%</td></tr>`;
    tbody.innerHTML = html;

    // Render Biểu đồ Chart.js
    const labels12Thang = ["T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8", "T9", "T10", "T11", "T12"];
    const bangMau = ["#0082C8", "#0ea5e9", "#f59e0b", "#10b981", "#8b5cf6", "#64748b"];

    const ctxTrend = document.getElementById("chartBcKhoTrend")?.getContext("2d");
    if (ctxTrend) {
        if (chartKhoTrendInstance) chartKhoTrendInstance.destroy();
        chartKhoTrendInstance = new Chart(ctxTrend, {
            type: "bar",
            data: {
                labels: labels12Thang,
                datasets: danhMuc.map((c, idx) => ({
                    label: c.ten.replace(/^\d+\.\s*/, ""),
                    data: c.thang.map((v) => Math.round(v / 1000000 * 100) / 100),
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

    const titlePie = document.getElementById("titleChartBcKhoPie");
    if (titlePie) {
        titlePie.textContent =
            thangChon === "ALL"
                ? "Cơ cấu Chi phí Kho (Cả năm)"
                : `Cơ cấu Chi phí Kho (Tháng ${thangChon})`;
    }

    const pieValues = danhMuc.map((c) =>
        thangChon === "ALL" ? c.thang.reduce((a, b) => a + b, 0) : c.thang[Number(thangChon) - 1]
    );

    const ctxPie = document.getElementById("chartBcKhoPie")?.getContext("2d");
    if (ctxPie) {
        if (chartKhoPieInstance) chartKhoPieInstance.destroy();
        chartKhoPieInstance = new Chart(ctxPie, {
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

window.khoiChayBaoCaoKho = async function (batBuocTaiLai = false) {
    khoiTaoBoLocNamKho();

    if (!daKhoiTaoSuKienKho) {
        document.getElementById("bcKhoNam")?.addEventListener("change", () => window.khoiChayBaoCaoKho(false));
        document.getElementById("bcKhoThang")?.addEventListener("change", () => {
            const nam = Number(document.getElementById("bcKhoNam")?.value || new Date().getFullYear());
            if (cacheNamKho.has(nam)) renderGiaoDienBaoCaoKho(cacheNamKho.get(nam));
        });
        document.getElementById("bcKhoNganh")?.addEventListener("change", () => {
            const nam = Number(document.getElementById("bcKhoNam")?.value || new Date().getFullYear());
            if (cacheNamKho.has(nam)) renderGiaoDienBaoCaoKho(cacheNamKho.get(nam));
        });
        document.getElementById("btnTaiBaoCaoKho")?.addEventListener("click", () => window.khoiChayBaoCaoKho(true));
        daKhoiTaoSuKienKho = true;
    }

    const nam = Number(document.getElementById("bcKhoNam")?.value || new Date().getFullYear());
    const duLieu = await taiDuLieuChiPhiKhoNam(nam, batBuocTaiLai);
    renderGiaoDienBaoCaoKho(duLieu);
};
