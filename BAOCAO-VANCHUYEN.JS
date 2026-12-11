import { collection, getDocs, query, where, getAggregateFromServer, sum } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const db = window.db;
let cacheDanhSachXe = null;
const cacheBaoCaoVC = new Map();
let chartVcTrendInstance = null;
let chartVcPieInstance = null;
let daKhoiTaoSuKienVC = false;
let nganhHienTai = chuanHoaNganhVC(window.nganhHienTai || "All");
window.nganhHienTai = nganhHienTai;

// Chuẩn hóa giá trị ngành để đồng bộ giữa bộ lọc ("All", "Sơn", "TBVS") và logic tính tiền
function chuanHoaNganhVC(val) {
    const raw = String(val || "All").trim();
    const lower = raw.toLowerCase();
    if (lower === "all" || lower === "tất cả" || lower === "tất cả ngành") return "All";
    if (lower === "sơn" || lower === "ngành sơn" || lower === "son") return "Sơn";
    if (lower === "tbvs" || lower === "ngành tbvs") return "TBVS";
    return raw;
}

// Lấy số tiền của từng bản ghi CHIPHI theo ngành đang chọn
function layTienChiPhiTheoNganh(d, nganhChon) {
    const nganh = chuanHoaNganhVC(nganhChon);
    if (nganh === "Sơn") {
        return Number(d.tienSon ?? 0);
    }
    if (nganh === "TBVS") {
        return Number(d.tienTBVS ?? 0);
    }
    return Number(d.chiPhiGoc ?? d.tongTien ?? d.soTien ?? 0);
}

// Chuẩn hóa biển số xe để so sánh chính xác
function chuanHoaBienSo(bs) {
    return String(bs || "").trim().toUpperCase().replace(/[\s.-]/g, "");
}

function dinhDangBienSoHienThi(bs) {
    return String(bs || "").trim().toUpperCase();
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

// Tải và cache danh sách xe từ PHUONGTIEN
async function taiDanhSachXeVC(batBuocTaiLai = false) {
    if (!batBuocTaiLai && cacheDanhSachXe) return cacheDanhSachXe;
    const snapXe = await getDocs(collection(db, "PHUONGTIEN"));
    const map = new Map();
    snapXe.forEach((docSnap) => {
        const d = docSnap.data();
        const rawBs = d.bienSo || d.bienKiemSoat || docSnap.id;
        const key = chuanHoaBienSo(rawBs);
        if (key) map.set(key, dinhDangBienSoHienThi(rawBs));
    });
    cacheDanhSachXe = map;
    return cacheDanhSachXe;
}

// Tính tổng phía server Firebase (hỗ trợ truyền cụ thể nganhTuyChon để phục vụ xuất 3 bảng)
async function taiDuLieuBaoCaoVCTuServer(namCanLay, xeChon = "ALL", batBuocTaiLai = false, nganhTuyChon = null) {
    const nganhChon = chuanHoaNganhVC(nganhTuyChon || nganhHienTai);
    const cacheKey = `${namCanLay}_${xeChon}_${nganhChon}`;
    if (!batBuocTaiLai && cacheBaoCaoVC.has(cacheKey)) {
        return cacheBaoCaoVC.get(cacheKey);
    }
    const loadingEl = document.getElementById("loadingBaoCaoVC");
    if (loadingEl) {
        loadingEl.style.display = "block";
        loadingEl.innerHTML = `<i class="fa fa-spinner fa-spin"></i> Đang tính toán dữ liệu vận chuyển năm ${namCanLay} trên máy chủ...`;
    }
    const nhienLieu = Array(12).fill(0);
    const phiCauDuong = Array(12).fill(0);
    const phiCauDuongTBVS = Array(12).fill(0);
    const thueXe = Array(12).fill(0);
    const luongTaiXe = Array(12).fill(0);
    const dangKiemBaoHiem = Array(12).fill(0);
    const suaChuaXe = Array(12).fill(0);
    const luongKm = Array(12).fill(0);
    const luongSanLuong = Array(12).fill(0);
    const doanhThu = Array(12).fill(0);
    const km = Array(12).fill(0);
    const bienSoGoc = xeChon !== "ALL" ? cacheDanhSachXe?.get(xeChon) : null;

    try {
        const promAgg = [];
        for (let thang = 1; thang <= 12; thang++) {
            // 1. NHIENLIEU (Server sum) - Tất cả ngành lấy từ NHIENLIEU
            if (nganhChon === "All") {
                const condsNL = [where("nam", "==", Number(namCanLay)), where("thang", "==", thang)];
                if (bienSoGoc) condsNL.push(where("bienSo", "==", bienSoGoc));
                const qNL = query(collection(db, "NHIENLIEU"), ...condsNL);
                promAgg.push(getAggregateFromServer(qNL, { tong: sum("soTien") }).then((s) => {
                    nhienLieu[thang - 1] += s.data().tong || 0;
                }));
            }
            // 2. EPASS (Server sum)
            const condsEpass = [where("nam", "==", Number(namCanLay)), where("thang", "==", thang)];
            if (bienSoGoc) condsEpass.push(where("bienSo", "==", bienSoGoc));
            const qEpass = query(collection(db, "EPASS"), ...condsEpass);
            promAgg.push(getAggregateFromServer(qEpass, { tong: sum("soTien") }).then((s) => {
                if (nganhChon !== "TBVS") {
                    phiCauDuong[thang - 1] += s.data().tong || 0;
                }
            }));
            // 3. BENCAUPHA (Server sum)
            const condsBcp = [where("nam", "==", Number(namCanLay)), where("thang", "==", thang)];
            if (bienSoGoc) condsBcp.push(where("bienSo", "==", bienSoGoc));
            const qBcp = query(collection(db, "BENCAUPHA"), ...condsBcp);
            promAgg.push(getAggregateFromServer(qBcp, { tong: sum("soTien") }).then((s) => {
                if (nganhChon !== "TBVS") {
                    phiCauDuong[thang - 1] += s.data().tong || 0;
                }
            }));
            // 4. TUYENDUONG: Doanh thu & Km (Server sum)
            const condsTuyen = [where("nam", "==", Number(namCanLay)), where("thang", "==", thang)];
            if (nganhChon && nganhChon !== "All") condsTuyen.push(where("nganh", "==", nganhChon));
            if (bienSoGoc) condsTuyen.push(where("bienSo", "==", bienSoGoc));
            const qTuyen = query(collection(db, "TUYENDUONG"), ...condsTuyen);
            promAgg.push(getAggregateFromServer(qTuyen, { tongDT: sum("thanhTien"), tongKm: sum("kmKhachVtracking") }).then((s) => {
                doanhThu[thang - 1] += s.data().tongDT || 0;
                km[thang - 1] += s.data().tongKm || 0;
            }));
        }

        // 5. CHIPHI
        const condsChiPhi = [where("nam", "==", Number(namCanLay))];
        if (bienSoGoc) condsChiPhi.push(where("phuongTien", "==", bienSoGoc));
        const qChiPhi = query(collection(db, "CHIPHI"), ...condsChiPhi);
        const promChiPhi = getDocs(qChiPhi).then((snapChiPhi) => {
            snapChiPhi.forEach((docSnap) => {
                const d = docSnap.data();
                const rawThang = Number(d.thang);
                if (!rawThang || rawThang < 1 || rawThang > 12) return;
                const idx = rawThang - 1;
                const hm = String(d.hangMuc || d.noiDung || "").trim().toLowerCase();

                if (hm === "bot") {
                    phiCauDuongTBVS[idx] += Number(d.tienTBVS ?? 0);
                    return;
                }
                if (hm === "nhiên liệu") {
                    if (nganhChon === "Sơn") {
                        nhienLieu[idx] += Number(d.tienSon ?? 0);
                    } else if (nganhChon === "TBVS") {
                        nhienLieu[idx] += Number(d.tienTBVS ?? 0);
                    }
                    return;
                }

                const tien = layTienChiPhiTheoNganh(d, nganhChon);
                if (tien === 0) return;

                if (hm === "thuê xe") {
                    thueXe[idx] += tien;
                } else if (hm === "lương vị trí, phụ cấp tx" || hm === "trích bh, cđ: tx") {
                    luongTaiXe[idx] += tien;
                } else if (hm === "đăng kiểm" || hm === "bảo hiểm xe") {
                    dangKiemBaoHiem[idx] += tien;
                } else if (hm === "bảo trì, bảo dưỡng xe" || hm === "giám sát hành trình") {
                    suaChuaXe[idx] += tien;
                } else if (hm === "lương km tài xế") {
                    luongKm[idx] += tien;
                } else if (hm === "lương sản lượng tài xế") {
                    luongSanLuong[idx] += tien;
                }
            });
        });

        await Promise.all([...promAgg, promChiPhi]);

        if (nganhChon === "TBVS") {
            for (let i = 0; i < 12; i++) {
                phiCauDuong[i] = phiCauDuongTBVS[i];
            }
        } else if (nganhChon === "Sơn") {
            for (let i = 0; i < 12; i++) {
                phiCauDuong[i] = phiCauDuong[i] - phiCauDuongTBVS[i];
            }
        }

        const ketQua = { thueXe, luongTaiXe, dangKiemBaoHiem, suaChuaXe, nhienLieu, phiCauDuong, luongKm, luongSanLuong, doanhThu, km };
        cacheBaoCaoVC.set(cacheKey, ketQua);
        return ketQua;
    } catch (e) {
        console.error("Lỗi tải báo cáo vận chuyển server:", e);
        if (loadingEl) {
            loadingEl.style.display = "block";
            if (e.message && e.message.includes("https://console.firebase.google.com")) {
                const link = e.message.match(/https:\/\/console\.firebase\.google\.com[^\s]*/)?.[0] || "";
                loadingEl.innerHTML = `<span style="color:#b91c1c;"><b>Thiếu Composite Index:</b> Vui lòng <a href="${link}" target="_blank" style="text-decoration:underline;font-weight:bold;color:#b91c1c;">nhấp vào đây để tạo Index tự động</a> trên Firebase Console.</span>`;
            } else {
                loadingEl.innerHTML = `<span style="color:#b91c1c;">Lỗi: ${e.message}</span>`;
            }
        }
        throw e;
    } finally {
        if (loadingEl && (!loadingEl.innerHTML || !loadingEl.innerHTML.includes("<span"))) {
            loadingEl.style.display = "none";
        }
    }
}

function taoCauTrucBangVC(duLieuNam) {
    const danhMuc = [
        { key: "thueXe", ten: "1. Thuê xe", loai: "DINH_PHI", thang: duLieuNam.thueXe },
        { key: "luongTaiXe", ten: "2. Lương vị trí, phụ cấp, BHXH Tài xế", loai: "BIEN_PHI", thang: duLieuNam.luongTaiXe },
        { key: "dangKiemBaoHiem", ten: "3. Đăng kiểm, bảo hiểm xe", loai: "DINH_PHI", thang: duLieuNam.dangKiemBaoHiem },
        { key: "suaChuaXe", ten: "4. Bảo trì, Sửa chữa xe", loai: "DINH_PHI", thang: duLieuNam.suaChuaXe },
        { key: "nhienLieu", ten: "5. Nhiên liệu", loai: "BIEN_PHI", thang: duLieuNam.nhienLieu },
        { key: "phiCauDuong", ten: "6. Phí cầu đường", loai: "BIEN_PHI", thang: duLieuNam.phiCauDuong },
        { key: "luongKm", ten: "7. Lương km", loai: "BIEN_PHI", thang: duLieuNam.luongKm },
        { key: "luongSanLuong", ten: "8. Lương sản lượng", loai: "BIEN_PHI", thang: duLieuNam.luongSanLuong }
    ];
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

    const tongCaNam = tongTheoThang.reduce((a, b) => a + b, 0);
    return { danhMuc, tongTheoThang, bienPhiTheoThang, dinhPhiTheoThang, tongCaNam };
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
    const { danhMuc, tongTheoThang, bienPhiTheoThang, dinhPhiTheoThang, tongCaNam } = taoCauTrucBangVC(duLieuNam);
    const dtTheoThang = duLieuNam.doanhThu;
    const kmTheoThang = duLieuNam.km;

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
    const bangMau = ["#0082C8", "#f59e0b", "#10b981", "#6366f1", "#ef4444", "#64748b", "#06b6d4", "#8b5cf6"];
    const ctxTrend = document.getElementById("chartBcVcTrend")?.getContext("2d");
    if (ctxTrend) {
        if (chartVcTrendInstance) chartVcTrendInstance.destroy();
        chartVcTrendInstance = new Chart(ctxTrend, {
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

// Chuẩn bị dữ liệu 3 bảng để xuất XLSX / PDF
async function layDuLieuBaBangDeXuat() {
    const nam = Number(document.getElementById("bcVcNam")?.value || new Date().getFullYear());
    const xeChon = document.getElementById("bcVcXe")?.value || "ALL";
    const bienSoGoc = xeChon !== "ALL" ? (cacheDanhSachXe?.get(xeChon) || xeChon) : "Tất cả xe";

    const [duLieuAll, duLieuSon, duLieuTBVS] = await Promise.all([
        taiDuLieuBaoCaoVCTuServer(nam, xeChon, false, "All"),
        taiDuLieuBaoCaoVCTuServer(nam, xeChon, false, "Sơn"),
        taiDuLieuBaoCaoVCTuServer(nam, xeChon, false, "TBVS")
    ]);

    return {
        nam,
        xeChon,
        bienSoGoc,
        cacBang: [
            {
                tieuDe: "1. BẢNG TỔNG HỢP CHI PHÍ VẬN CHUYỂN",
                sheetName: "Tong hop CPVC",
                duLieu: taoCauTrucBangVC(duLieuAll)
            },
            {
                tieuDe: "2. BẢNG PHÂN BỔ CHI PHÍ VẬN CHUYỂN - NGÀNH SƠN",
                sheetName: "Phan bo Nganh Son",
                duLieu: taoCauTrucBangVC(duLieuSon)
            },
            {
                tieuDe: "3. BẢNG PHÂN BỔ CHI PHÍ VẬN CHUYỂN - NGÀNH THIẾT BỊ VỆ SINH",
                sheetName: "Phan bo Nganh TBVS",
                duLieu: taoCauTrucBangVC(duLieuTBVS)
            }
        ]
    };
}

// Xuất file XLSX gồm 3 bảng giống giao diện trên app
async function xuatBaoCaoVanChuyenXLSX() {
    if (typeof XLSX === "undefined") {
        alert("Chưa tải thư viện xuất Excel (XLSX). Vui lòng kiểm tra kết nối mạng!");
        return;
    }

    const { nam, xeChon, bienSoGoc, cacBang } = await layDuLieuBaBangDeXuat();
    const wb = XLSX.utils.book_new();
    const aoa = [];
    const merges = [];

    aoa.push([`BÁO CÁO CHI PHÍ VẬN CHUYỂN NĂM ${nam} - PHƯƠNG TIỆN: ${bienSoGoc}`]);
    merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: 14 } });
    aoa.push([]);

    const headerCols = [
        "Hạng mục chi phí Vận chuyển",
        "T1", "T2", "T3", "T4", "T5", "T6",
        "T7", "T8", "T9", "T10", "T11", "T12",
        "Tổng năm", "Tỷ trọng"
    ];

    cacBang.forEach((b) => {
        const titleRowIdx = aoa.length;
        aoa.push([b.tieuDe]);
        merges.push({ s: { r: titleRowIdx, c: 0 }, e: { r: titleRowIdx, c: 14 } });
        aoa.push(headerCols);

        const { danhMuc, tongTheoThang, tongCaNam } = b.duLieu;
        danhMuc.forEach((cat) => {
            const sumRow = cat.thang.reduce((acc, v) => acc + v, 0);
            const tyTrong = tongCaNam > 0 ? Number(((sumRow / tongCaNam) * 100).toFixed(1)) / 100 : 0;
            const row = [cat.ten];
            for (let m = 0; m < 12; m++) {
                row.push(Math.round(Number(cat.thang[m]) || 0));
            }
            row.push(Math.round(sumRow));
            row.push(tyTrong);
            aoa.push(row);
        });

        const totalRow = ["TỔNG CỘNG CHI PHÍ VẬN CHUYỂN"];
        for (let m = 0; m < 12; m++) {
            totalRow.push(Math.round(Number(tongTheoThang[m]) || 0));
        }
        totalRow.push(Math.round(tongCaNam));
        totalRow.push(1);
        aoa.push(totalRow);
        aoa.push([]);
    });

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!merges"] = merges;
    ws["!cols"] = [
        { wch: 36 },
        { wch: 13 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, { wch: 13 },
        { wch: 13 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, { wch: 13 }, { wch: 13 },
        { wch: 15 }, { wch: 10 }
    ];

    // Định dạng số kiểu Việt Nam (#,##0) và % cho các ô dữ liệu
    const range = XLSX.utils.decode_range(ws["!ref"]);
    for (let R = 2; R <= range.e.r; R++) {
        for (let C = 1; C <= 13; C++) {
            const cell = ws[XLSX.utils.encode_cell({ r: R, c: C })];
            if (cell && typeof cell.v === "number") {
                cell.z = "#,##0";
            }
        }
        const pctCell = ws[XLSX.utils.encode_cell({ r: R, c: 14 })];
        if (pctCell && typeof pctCell.v === "number") {
            pctCell.z = "0.0%";
        }
    }

    XLSX.utils.book_append_sheet(wb, ws, `CPVC_${nam}`);
    const suffixXe = xeChon !== "ALL" ? `_${xeChon}` : "";
    XLSX.writeFile(wb, `BaoCao_ChiPhi_VanChuyen_${nam}${suffixXe}.xlsx`);
}

// Xuất PDF (mở cửa sổ in khổ ngang A4) gồm 3 bảng giống bảng trên app
async function xuatBaoCaoVanChuyenPDF() {
    const { nam, bienSoGoc, cacBang } = await layDuLieuBaBangDeXuat();
    const ngayIn = new Date().toLocaleDateString("vi-VN");

    const renderMotBangHtml = (b) => {
        const { danhMuc, tongTheoThang, tongCaNam } = b.duLieu;
        let rowsHtml = "";
        danhMuc.forEach((cat) => {
            const sumRow = cat.thang.reduce((acc, v) => acc + v, 0);
            const tyTrong = tongCaNam > 0 ? ((sumRow / tongCaNam) * 100).toFixed(1) + "%" : "0%";
            rowsHtml += `<tr><td class="col-name">${cat.ten}</td>`;
            for (let m = 0; m < 12; m++) {
                rowsHtml += `<td>${dinhDangSoBang(cat.thang[m])}</td>`;
            }
            rowsHtml += `<td class="col-sum">${dinhDangSoBang(sumRow)}</td><td class="col-pct">${tyTrong}</td></tr>`;
        });

        rowsHtml += `<tr class="row-total"><td class="col-name">TỔNG CỘNG CHI PHÍ VẬN CHUYỂN</td>`;
        for (let m = 0; m < 12; m++) {
            rowsHtml += `<td>${dinhDangSoBang(tongTheoThang[m])}</td>`;
        }
        rowsHtml += `<td class="col-sum">${dinhDangSoBang(tongCaNam)}</td><td class="col-pct">100%</td></tr>`;

        return `
            <div class="section-block">
                <div class="section-title">${b.tieuDe}</div>
                <table>
                    <thead>
                        <tr>
                            <th class="col-name">Hạng mục chi phí Vận chuyển</th>
                            <th>T1</th><th>T2</th><th>T3</th><th>T4</th><th>T5</th><th>T6</th>
                            <th>T7</th><th>T8</th><th>T9</th><th>T10</th><th>T11</th><th>T12</th>
                            <th>Tổng năm</th>
                            <th>Tỷ trọng</th>
                        </tr>
                    </thead>
                    <tbody>${rowsHtml}</tbody>
                </table>
            </div>
        `;
    };

    const htmlDoc = `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8">
<title>Báo cáo Chi phí Vận chuyển năm ${nam}</title>
<style>
    @page { size: A4 landscape; margin: 8mm; }
    * { box-sizing: border-box; }
    body {
        font-family: "Roboto", Arial, sans-serif;
        color: #0f172a;
        margin: 0;
        padding: 0;
        font-size: 9.5px;
    }
    .report-header {
        display: flex;
        justify-content: space-between;
        align-items: flex-end;
        border-bottom: 2px solid #0082C8;
        padding-bottom: 6px;
        margin-bottom: 10px;
    }
    .report-header h1 {
        margin: 0;
        font-size: 14px;
        color: #0082C8;
        text-transform: uppercase;
    }
    .report-meta {
        font-size: 9.5px;
        color: #475569;
        text-align: right;
    }
    .section-block {
        margin-bottom: 11px;
        page-break-inside: avoid;
    }
    .section-title {
        font-size: 10.5px;
        font-weight: 700;
        color: #1e293b;
        background: #e0f2fe;
        border-left: 4px solid #0082C8;
        padding: 4px 8px;
        margin-bottom: 4px;
    }
    table {
        width: 100%;
        border-collapse: collapse;
        table-layout: fixed;
    }
    th, td {
        border: 1px solid #cbd5e1;
        padding: 3.5px 4px;
        text-align: right;
        white-space: nowrap;
        overflow: hidden;
    }
    th {
        background: #f1f5f9;
        color: #1e293b;
        font-weight: 700;
        text-align: center;
    }
    th.col-name, td.col-name {
        width: 21%;
        text-align: left;
        white-space: normal;
    }
    td.col-sum {
        font-weight: 700;
        background: #f8fafc;
    }
    td.col-pct {
        text-align: center;
        width: 5.5%;
    }
    tr.row-total td {
        background: #dbeafe;
        font-weight: 700;
        color: #0f172a;
        border-top: 1.5px solid #64748b;
    }
</style>
</head>
<body>
    <div class="report-header">
        <div>
            <h1>BÁO CÁO TỔNG HỢP & PHÂN BỔ CHI PHÍ VẬN CHUYỂN NĂM ${nam}</h1>
            <div style="margin-top:2px; font-size:10px; color:#334155;">Phương tiện: <b>${bienSoGoc}</b> | Đơn vị tính: VNĐ</div>
        </div>
        <div class="report-meta">Ngày xuất: ${ngayIn}</div>
    </div>
    ${cacBang.map(renderMotBangHtml).join("")}
    <script>
        window.onload = function() {
            setTimeout(function() { window.print(); }, 250);
        };
    </script>
</body>
</html>`;

    const winPrint = window.open("", "_blank");
    if (!winPrint) {
        alert("Trình duyệt đang chặn cửa sổ bật lên (Pop-up). Vui lòng cho phép Pop-up để xuất PDF!");
        return;
    }
    winPrint.document.open();
    winPrint.document.write(htmlDoc);
    winPrint.document.close();
}

async function xuLyDoiNamHoacXeVC(batBuocTaiLai = false) {
    const nam = Number(document.getElementById("bcVcNam")?.value || new Date().getFullYear());
    const xeChon = document.getElementById("bcVcXe")?.value || "ALL";
    const duLieu = await taiDuLieuBaoCaoVCTuServer(nam, xeChon, batBuocTaiLai);
    renderGiaoDienBaoCaoVC(duLieu);
}

window.khoiChayBaoCaoVanChuyen = async function (batBuocTaiLai = false) {
    khoiTaoBoLocNamVC();
    if (!daKhoiTaoSuKienVC) {
        document.getElementById("bcVcNam")?.addEventListener("change", () => xuLyDoiNamHoacXeVC(false));
        document.getElementById("bcVcThang")?.addEventListener("change", () => {
            const nam = Number(document.getElementById("bcVcNam")?.value || new Date().getFullYear());
            const xeChon = document.getElementById("bcVcXe")?.value || "ALL";
            const nganhChon = chuanHoaNganhVC(nganhHienTai);
            const cacheKey = `${nam}_${xeChon}_${nganhChon}`;
            if (cacheBaoCaoVC.has(cacheKey)) renderGiaoDienBaoCaoVC(cacheBaoCaoVC.get(cacheKey));
        });
        document.getElementById("bcVcXe")?.addEventListener("change", () => xuLyDoiNamHoacXeVC(false));

        const xuLyDoiNganh = (e) => {
            nganhHienTai = chuanHoaNganhVC(e.target.value);
            window.nganhHienTai = nganhHienTai;
            const selVcNganh = document.getElementById("bcVcNganh");
            if (selVcNganh && selVcNganh.value !== nganhHienTai) {
                selVcNganh.value = nganhHienTai;
            }
            xuLyDoiNamHoacXeVC(false);
        };
        document.getElementById("boLocNganh")?.addEventListener("change", xuLyDoiNganh);
        document.getElementById("bcVcNganh")?.addEventListener("change", xuLyDoiNganh);

        document.getElementById("btnTaiBaoCaoVC")?.addEventListener("click", () => {
            cacheBaoCaoVC.clear();
            window.khoiChayBaoCaoVanChuyen(true);
        });

        // Sự kiện nút Xuất (XLSX / PDF)
        const btnXuat = document.getElementById("btnXuatBaoCaoVC");
        const menuXuat = document.getElementById("menuXuatBaoCaoVC");
        btnXuat?.addEventListener("click", (e) => {
            e.stopPropagation();
            if (!menuXuat) return;
            menuXuat.style.display = menuXuat.style.display === "block" ? "none" : "block";
        });
        document.addEventListener("click", (e) => {
            if (menuXuat && !document.getElementById("wrapXuatBaoCaoVC")?.contains(e.target)) {
                menuXuat.style.display = "none";
            }
        });
        document.getElementById("btnXuatVcXlsx")?.addEventListener("click", async () => {
            if (menuXuat) menuXuat.style.display = "none";
            await xuatBaoCaoVanChuyenXLSX();
        });
        document.getElementById("btnXuatVcPdf")?.addEventListener("click", async () => {
            if (menuXuat) menuXuat.style.display = "none";
            await xuatBaoCaoVanChuyenPDF();
        });

        daKhoiTaoSuKienVC = true;
    }
    const dsXeMap = await taiDanhSachXeVC(batBuocTaiLai);
    capNhatDropdownXeVC(dsXeMap);
    await xuLyDoiNamHoacXeVC(batBuocTaiLai);
};
