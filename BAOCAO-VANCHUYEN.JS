import { collection, getDocs, query, where, getAggregateFromServer, sum } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const db = window.db;
let cacheDanhSachXe = null;
const cacheBaoCaoVC = new Map();
let chartVcTrendInstance = null;
let chartVcPieInstance = null;
let chartVcBar4Instance = null;
let daKhoiTaoSuKienVC = false;
let excelJsLoadingPromise = null;
let nganhHienTai = chuanHoaNganhVC(window.nganhHienTai || "All");
window.nganhHienTai = nganhHienTai;
let loaDangDocKeyVC = null;
const danhSachVanBanLoaVC = new Map();

function chuanHoaNganhVC(val) {
    const raw = String(val || "All").trim();
    const lower = raw.toLowerCase();
    if (lower === "all" || lower === "tất cả" || lower === "tất cả ngành") return "All";
    if (lower === "sơn" || lower === "ngành sơn" || lower === "son") return "Sơn";
    if (lower === "tbvs" || lower === "ngành tbvs" || lower === "thiết bị vệ sinh") return "TBVS";
    return raw;
}

function layTienChiPhiTheoNganh(d, nganhChon) {
    const nganh = chuanHoaNganhVC(nganhChon);
    if (nganh === "Sơn") return Number(d.tienSon ?? 0);
    if (nganh === "TBVS") return Number(d.tienTBVS ?? 0);
    return Number(d.chiPhiGoc ?? d.tongTien ?? d.soTien ?? 0);
}

function chuanHoaBienSo(bs) {
    return String(bs || "").trim().toUpperCase().replace(/[\s.-]/g, "");
}

function dinhDangBienSoHienThi(bs) {
    return String(bs || "").trim().toUpperCase();
}

function dinhDangTienVND(so) {
    return Math.round(Number(so) || 0).toLocaleString("vi-VN") + " đ";
}

function dinhDangTienTrieu(so) {
    return Math.round((Number(so) || 0) / 1000000).toLocaleString("vi-VN") + " tr";
}

function dinhDangDonGia(so) {
    return Math.round(Number(so) || 0).toLocaleString("vi-VN") + " đ/km";
}

function parseNgayApDungMs(val) {
    if (!val) return null;
    if (typeof val?.toMillis === "function") return val.toMillis();
    const s = String(val).trim();
    const parts = s.split("/");
    if (parts.length === 3) {
        const d = Number(parts[0]);
        const m = Number(parts[1]);
        const y = Number(parts[2]);
        if (d && m && y) return new Date(y, m - 1, d).getTime();
    }
    const fallback = Date.parse(s);
    return Number.isNaN(fallback) ? null : fallback;
}

// Quy đổi sang triệu đồng cho bảng trên app: < 1.000.000đ hiển thị 1 số lẻ, >= 1.000.000đ làm tròn số nguyên triệu
function dinhDangSoBang(so) {
    const raw = Number(so) || 0;
    if (raw === 0) return "-";
    const trieu = raw / 1000000;
    if (Math.abs(raw) < 1000000) {
        const rounded1 = Math.round(trieu * 10) / 10;
        if (rounded1 === 0) return "-";
        return rounded1.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    }
    const val = Math.round(trieu);
    return val === 0 ? "-" : val.toLocaleString("vi-VN", { maximumFractionDigits: 0 });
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

async function taiDuLieuBaoCaoVCTuServer(namCanLay, xeChon = "ALL", batBuocTaiLai = false, nganhEpBuoc = null) {
    const nganhChon = chuanHoaNganhVC(nganhEpBuoc || nganhHienTai);
    const cacheKey = `${namCanLay}_${xeChon}_${nganhChon}`;
    if (!batBuocTaiLai && cacheBaoCaoVC.has(cacheKey)) {
        return cacheBaoCaoVC.get(cacheKey);
    }
    const loadingEl = document.getElementById("loadingBaoCaoVC");
    if (loadingEl) {
        loadingEl.style.display = "block";
        loadingEl.innerHTML = `<i class="fa fa-spinner fa-spin"></i> Đang tính toán dữ liệu trên máy chủ...`;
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
    let tongKmPhuongTien = 0;
    const bienSoGoc = xeChon !== "ALL" ? cacheDanhSachXe?.get(xeChon) : null;
    try {
        const promAgg = [];
        for (let thang = 1; thang <= 12; thang++) {
            if (nganhChon === "All") {
                const condsNL = [where("nam", "==", Number(namCanLay)), where("thang", "==", thang)];
                if (bienSoGoc) condsNL.push(where("bienSo", "==", bienSoGoc));
                const qNL = query(collection(db, "NHIENLIEU"), ...condsNL);
                promAgg.push(getAggregateFromServer(qNL, { tong: sum("soTien") }).then((s) => {
                    nhienLieu[thang - 1] += s.data().tong || 0;
                }));
            }
            const condsEpass = [where("nam", "==", Number(namCanLay)), where("thang", "==", thang)];
            if (bienSoGoc) condsEpass.push(where("bienSo", "==", bienSoGoc));
            const qEpass = query(collection(db, "EPASS"), ...condsEpass);
            promAgg.push(getAggregateFromServer(qEpass, { tong: sum("soTien") }).then((s) => {
                if (nganhChon !== "TBVS") phiCauDuong[thang - 1] += s.data().tong || 0;
            }));
            const condsBcp = [where("nam", "==", Number(namCanLay)), where("thang", "==", thang)];
            if (bienSoGoc) condsBcp.push(where("bienSo", "==", bienSoGoc));
            const qBcp = query(collection(db, "BENCAUPHA"), ...condsBcp);
            promAgg.push(getAggregateFromServer(qBcp, { tong: sum("soTien") }).then((s) => {
                if (nganhChon !== "TBVS") phiCauDuong[thang - 1] += s.data().tong || 0;
            }));
            const condsTuyen = [where("nam", "==", Number(namCanLay)), where("thang", "==", thang)];
            if (nganhChon && nganhChon !== "All") condsTuyen.push(where("nganh", "==", nganhChon));
            if (bienSoGoc) condsTuyen.push(where("bienSo", "==", bienSoGoc));
            const qTuyen = query(collection(db, "TUYENDUONG"), ...condsTuyen);
            promAgg.push(getAggregateFromServer(qTuyen, { tongDT: sum("thanhTien"), tongKm: sum("kmKhachVtracking") }).then((s) => {
                doanhThu[thang - 1] += s.data().tongDT || 0;
                km[thang - 1] += s.data().tongKm || 0;
            }));
        }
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
                    if (nganhChon === "Sơn") nhienLieu[idx] += Number(d.tienSon ?? 0);
                    else if (nganhChon === "TBVS") nhienLieu[idx] += Number(d.tienTBVS ?? 0);
                    return;
                }
                const tien = layTienChiPhiTheoNganh(d, nganhChon);
                if (tien === 0) return;
                if (hm === "thuê xe") thueXe[idx] += tien;
                else if (hm === "lương vị trí, phụ cấp tx" || hm === "trích bh, cđ: tx") luongTaiXe[idx] += tien;
                else if (hm === "đăng kiểm" || hm === "bảo hiểm xe") dangKiemBaoHiem[idx] += tien;
                else if (hm === "bảo trì, bảo dưỡng xe" || hm === "giám sát hành trình") suaChuaXe[idx] += tien;
                else if (hm === "lương km tài xế") luongKm[idx] += tien;
                else if (hm === "lương sản lượng tài xế") luongSanLuong[idx] += tien;
            });
        });
        const condsPT = [where("nam", "==", Number(namCanLay))];
        if (bienSoGoc) condsPT.push(where("bienSo", "==", bienSoGoc));
        const qPT = query(collection(db, "PHUONGTIEN"), ...condsPT);
        const promPT = getDocs(qPT).then((snapPT) => {
            const mapXe = new Map();
            snapPT.forEach((docSnap) => {
                const d = docSnap.data();
                const key = chuanHoaBienSo(d.bienSo || d.bienKiemSoat || "");
                const ms = parseNgayApDungMs(d.ngayApDung);
                const kmVal = Number(d.kmDauKy);
                if (!key || ms === null || Number.isNaN(kmVal)) return;
                if (!mapXe.has(key)) {
                    mapXe.set(key, { minMs: ms, kmXaNhat: kmVal, maxMs: ms, kmGanNhat: kmVal });
                } else {
                    const cur = mapXe.get(key);
                    if (ms < cur.minMs) {
                        cur.minMs = ms;
                        cur.kmXaNhat = kmVal;
                    }
                    if (ms > cur.maxMs) {
                        cur.maxMs = ms;
                        cur.kmGanNhat = kmVal;
                    }
                }
            });
            mapXe.forEach((v) => {
                tongKmPhuongTien += Math.max(0, v.kmGanNhat - v.kmXaNhat);
            });
        });
        await Promise.all([...promAgg, promChiPhi, promPT]);
        if (nganhChon === "TBVS") {
            for (let i = 0; i < 12; i++) phiCauDuong[i] = phiCauDuongTBVS[i];
        } else if (nganhChon === "Sơn") {
            for (let i = 0; i < 12; i++) phiCauDuong[i] = phiCauDuong[i] - phiCauDuongTBVS[i];
        }
        const ketQua = { thueXe, luongTaiXe, dangKiemBaoHiem, suaChuaXe, nhienLieu, phiCauDuong, luongKm, luongSanLuong, doanhThu, km, tongKmPhuongTien, nganhChon };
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

function tongHopMaTranVC(duLieuNam) {
    const danhMuc = [
        { key: "thueXe", ten: "1. Thuê xe", loai: "DINH_PHI", thang: duLieuNam.thueXe },
        { key: "luongTaiXe", ten: "2. Lương vị trí, phụ cấp, BHXH Tài xế", loai: "DINH_PHI", thang: duLieuNam.luongTaiXe },
        { key: "dangKiemBaoHiem", ten: "3. Đăng kiểm, bảo hiểm xe", loai: "DINH_PHI", thang: duLieuNam.dangKiemBaoHiem },
        { key: "suaChuaXe", ten: "4. Bảo trì, Sửa chữa xe", loai: "DINH_PHI", thang: duLieuNam.suaChuaXe },
        { key: "nhienLieu", ten: "5. Nhiên liệu", loai: "BIEN_PHI", thang: duLieuNam.nhienLieu },
        { key: "phiCauDuong", ten: "6. Phí cầu đường", loai: "BIEN_PHI", thang: duLieuNam.phiCauDuong },
        { key: "luongKm", ten: "7. Lương km", loai: "BIEN_PHI", thang: duLieuNam.luongKm },
        { key: "luongSanLuong", ten: "8. Lương SL", loai: "BIEN_PHI", thang: duLieuNam.luongSanLuong }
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
    return {
        danhMuc,
        tongTheoThang,
        bienPhiTheoThang,
        dinhPhiTheoThang,
        doanhThu: duLieuNam.doanhThu,
        km: duLieuNam.km,
        tongKmPhuongTien: duLieuNam.tongKmPhuongTien || 0
    };
}

function veBoGocRect(ctx, x, y, w, h, radius) {
    if (w <= 0 || h <= 0) return;
    const r = Math.min(radius, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    ctx.fill();
}

function damBaoKhungTyLeCpDtVC() {
    const elDonGia = document.getElementById("bcVcKpiDonGia");
    const cardDonGia = elDonGia?.closest(".bc-kpi-card") || elDonGia?.parentElement;
    const kpiContainer = cardDonGia?.parentElement;
    if (!kpiContainer || !cardDonGia) return null;
    let cardTyLe = document.getElementById("bcVcKpiCardDoanhThuKm");
    if (!cardTyLe) {
        cardTyLe = cardDonGia.cloneNode(true);
        cardTyLe.id = "bcVcKpiCardDoanhThuKm";
        cardTyLe.style.borderLeftColor = "#16a34a";
        const valClone = cardTyLe.querySelector("#bcVcKpiDonGia");
        if (valClone) valClone.id = "bcVcKpiDoanhThuKm";
        const subClone = cardTyLe.querySelector("#bcVcKpiTyLeDT");
        if (subClone) subClone.id = "bcVcKpiDoanhThuKmSub";
        cardDonGia.insertAdjacentElement("afterend", cardTyLe);
    }
    const labelEl = cardTyLe.querySelector(".bc-kpi-label, .kpi-title, .bc-kpi-title") || cardTyLe.firstElementChild;
    if (labelEl) {
        labelEl.innerHTML = `<strong style="font-weight:700;">TỶ LỆ CHI PHÍ / DOANH THU</strong>`;
    }
    if (kpiContainer.children.length >= 5) {
        kpiContainer.style.gridTemplateColumns = "repeat(auto-fit, minmax(195px, 1fr))";
    }
    return {
        elVal: document.getElementById("bcVcKpiDoanhThuKm"),
        elSub: document.getElementById("bcVcKpiDoanhThuKmSub")
    };
}

function tinhKmChia2TheoNganhKy(tongKm, thangChon, nganhDangXem, duLieuBaNganh, tongDT) {
    const layTongTheoKy = (arr12) => {
        if (!Array.isArray(arr12)) return 0;
        if (thangChon === "ALL") return arr12.reduce((a, b) => a + (Number(b) || 0), 0);
        return Number(arr12[Number(thangChon) - 1] || 0);
    };
    const kmChia2 = (Number(tongKm) || 0) / 2;
    const dtSonVal = duLieuBaNganh?.son ? layTongTheoKy(duLieuBaNganh.son.doanhThu) : (nganhDangXem === "Sơn" ? tongDT : 0);
    const kmTuyenSon = duLieuBaNganh?.son ? layTongTheoKy(duLieuBaNganh.son.km) : 0;
    const dtTbvsVal = duLieuBaNganh?.tbvs ? layTongTheoKy(duLieuBaNganh.tbvs.doanhThu) : (nganhDangXem === "TBVS" ? tongDT : 0);
    const kmTuyenTbvs = duLieuBaNganh?.tbvs ? layTongTheoKy(duLieuBaNganh.tbvs.km) : 0;
    let kmChia2Son = 0;
    let kmChia2Tbvs = 0;
    if (nganhDangXem === "Sơn") {
        kmChia2Son = kmChia2;
    } else if (nganhDangXem === "TBVS") {
        kmChia2Tbvs = kmChia2;
    } else if (kmChia2 > 0) {
        const tongKmTuyen = kmTuyenSon + kmTuyenTbvs;
        const tongDtHaiNganh = dtSonVal + dtTbvsVal;
        if (tongKmTuyen > 0) {
            kmChia2Son = kmChia2 * (kmTuyenSon / tongKmTuyen);
            kmChia2Tbvs = kmChia2 * (kmTuyenTbvs / tongKmTuyen);
        } else if (tongDtHaiNganh > 0) {
            kmChia2Son = kmChia2 * (dtSonVal / tongDtHaiNganh);
            kmChia2Tbvs = kmChia2 * (dtTbvsVal / tongDtHaiNganh);
        }
    }
    return { kmChia2, kmChia2Son, kmChia2Tbvs, dtSonVal, dtTbvsVal };
}

function renderGiaoDienBaoCaoVC(duLieuNam, duLieuBaNganh = null) {
    const thangChon = document.getElementById("bcVcThang")?.value || "ALL";
    const { danhMuc, tongTheoThang, bienPhiTheoThang, dinhPhiTheoThang, doanhThu: dtTheoThang, km: kmTheoThang } = tongHopMaTranVC(duLieuNam);
    let tongCP = 0, tongBP = 0, tongDP = 0, tongDT = 0, tongKm = 0;
    if (thangChon === "ALL") {
        tongCP = tongTheoThang.reduce((a, b) => a + b, 0);
        tongBP = bienPhiTheoThang.reduce((a, b) => a + b, 0);
        tongDP = dinhPhiTheoThang.reduce((a, b) => a + b, 0);
        tongDT = dtTheoThang.reduce((a, b) => a + b, 0);
        tongKm = duLieuNam.tongKmPhuongTien || 0;
    } else {
        const idx = Number(thangChon) - 1;
        tongCP = tongTheoThang[idx];
        tongBP = bienPhiTheoThang[idx];
        tongDP = dinhPhiTheoThang[idx];
        tongDT = dtTheoThang[idx];
        tongKm = kmTheoThang[idx];
    }
    const tyLeDT = tongDT > 0 ? ((tongCP / tongDT) * 100).toFixed(1) : "0.0";
    const pctBpTongPhi = tongCP > 0 ? ((tongBP / tongCP) * 100).toFixed(1) : "0.0";
    const pctBpDt = tongDT > 0 ? ((tongBP / tongDT) * 100).toFixed(1) : "0.0";
    const pctDpTongPhi = tongCP > 0 ? ((tongDP / tongCP) * 100).toFixed(1) : "0.0";
    const pctDpDt = tongDT > 0 ? ((tongDP / tongDT) * 100).toFixed(1) : "0.0";

    document.getElementById("bcVcKpiTong").textContent = dinhDangTienVND(tongCP);
    document.getElementById("bcVcKpiTongSub").textContent = `Chiếm ${tyLeDT}% doanh thu (${dinhDangTienVND(tongDT)})`;
    document.getElementById("bcVcKpiBienPhi").textContent = dinhDangTienVND(tongBP);
    document.getElementById("bcVcKpiBienPhiSub").innerHTML = `<strong style="font-weight:700;">Biến phí/∑ phí:</strong> ${pctBpTongPhi}% <strong style="font-weight:700;">Biến phí/DT:</strong> ${pctBpDt}%`;
    document.getElementById("bcVcKpiDinhPhi").textContent = dinhDangTienVND(tongDP);
    document.getElementById("bcVcKpiDinhPhiSub").innerHTML = `<strong style="font-weight:700;">Định phí/∑ phí:</strong> ${pctDpTongPhi}% <strong style="font-weight:700;">Định phí/DT:</strong> ${pctDpDt}%`;

    const donGiaKm = tongKm > 0 ? Math.round(tongCP / tongKm).toLocaleString("vi-VN") : "0";
    const donGiaDpKm = tongKm > 0 ? Math.round(tongDP / tongKm).toLocaleString("vi-VN") : "0";
    const donGiaBpKm = tongKm > 0 ? Math.round(tongBP / tongKm).toLocaleString("vi-VN") : "0";
    const elDonGia = document.getElementById("bcVcKpiDonGia");
    const elTyLeDT = document.getElementById("bcVcKpiTyLeDT");
    const subFontSize = elTyLeDT ? window.getComputedStyle(elTyLeDT).fontSize : "12px";
    if (elDonGia) {
        elDonGia.innerHTML = `<strong style="font-weight:700;">${donGiaKm} đ/km</strong> <span style="font-weight:400;font-size:${subFontSize};">(${Math.round(tongKm).toLocaleString("vi-VN")} km)</span>`;
    }
    if (elTyLeDT) {
        elTyLeDT.innerHTML = `<strong style="font-weight:700;">Định phí:</strong> ${donGiaDpKm}đ/km <strong style="font-weight:700;">Biến phí:</strong> ${donGiaBpKm}đ/km`;
    }
    // Khung thứ 5: TỶ LỆ CHI PHÍ / DOANH THU
    const khungTyLe = damBaoKhungTyLeCpDtVC();
    if (khungTyLe) {
        const nganhDangXem = duLieuNam.nganhChon || chuanHoaNganhVC(nganhHienTai);
        const layTongTheoKy = (arr12) => {
            if (!Array.isArray(arr12)) return 0;
            if (thangChon === "ALL") return arr12.reduce((a, b) => a + (Number(b) || 0), 0);
            return Number(arr12[Number(thangChon) - 1] || 0);
        };
        const cpSonVal = duLieuBaNganh?.son ? layTongTheoKy(duLieuBaNganh.son.tongTheoThang) : (nganhDangXem === "Sơn" ? tongCP : 0);
        const dtSonVal = duLieuBaNganh?.son ? layTongTheoKy(duLieuBaNganh.son.doanhThu) : (nganhDangXem === "Sơn" ? tongDT : 0);
        const cpTbvsVal = duLieuBaNganh?.tbvs ? layTongTheoKy(duLieuBaNganh.tbvs.tongTheoThang) : (nganhDangXem === "TBVS" ? tongCP : 0);
        const dtTbvsVal = duLieuBaNganh?.tbvs ? layTongTheoKy(duLieuBaNganh.tbvs.doanhThu) : (nganhDangXem === "TBVS" ? tongDT : 0);
        const pctAllStr = tongDT > 0 ? ((tongCP / tongDT) * 100).toFixed(1) : "0.0";
        const pctSonStr = dtSonVal > 0 ? ((cpSonVal / dtSonVal) * 100).toFixed(1) : "0.0";
        const pctTbvsStr = dtTbvsVal > 0 ? ((cpTbvsVal / dtTbvsVal) * 100).toFixed(1) : "0.0";
        if (khungTyLe.elVal) {
            khungTyLe.elVal.innerHTML = `<strong style="font-weight:700;">${pctAllStr}%</strong> <span style="font-weight:400;font-size:${subFontSize};">(${dinhDangTienTrieu(tongDT)})</span>`;
        }
        if (khungTyLe.elSub) {
            khungTyLe.elSub.innerHTML = `<strong style="font-weight:700;">Sơn:</strong> ${pctSonStr}% (${dinhDangTienTrieu(dtSonVal)}) <strong style="font-weight:700;">TBVS:</strong> ${pctTbvsStr}% (${dinhDangTienTrieu(dtTbvsVal)})`;
        }
    }
    const tbody = document.getElementById("tbodyBcVcMatrix");
    const theadRow = tbody?.closest("table")?.querySelector("thead tr");
    if (theadRow && !theadRow.querySelector('[data-col="cp-dt"]')) {
        const thCpDt = document.createElement("th");
        thCpDt.setAttribute("data-col", "cp-dt");
        thCpDt.textContent = "CP/DT";
        theadRow.appendChild(thCpDt);
    }
    const tongCaNam = tongTheoThang.reduce((a, b) => a + b, 0);
    const tongDtCaNam = dtTheoThang.reduce((a, b) => a + b, 0);
    const colHighlight = thangChon !== "ALL" ? Number(thangChon) - 1 : -1;
    let html = "";
    danhMuc.forEach((cat) => {
        const sumRow = cat.thang.reduce((a, b) => a + b, 0);
        const tyTrong = tongCaNam > 0 ? ((sumRow / tongCaNam) * 100).toFixed(1) + "%" : "0%";
        const cpTrenDtRow = tongDtCaNam > 0 ? ((sumRow / tongDtCaNam) * 100).toFixed(1) + "%" : "-";
        html += `<tr><td>${cat.ten}</td>`;
        for (let m = 0; m < 12; m++) {
            const cls = m === colHighlight ? 'class="bc-col-active"' : "";
            html += `<td ${cls}>${dinhDangSoBang(cat.thang[m])}</td>`;
        }
        html += `<td style="font-weight:700;">${dinhDangSoBang(sumRow)}</td><td>${tyTrong}</td><td>${cpTrenDtRow}</td></tr>`;
    });
    const cpTrenDtCaNam = tongDtCaNam > 0 ? ((tongCaNam / tongDtCaNam) * 100).toFixed(1) + "%" : "-";
    html += `<tr class="bc-row-total"><td>TỔNG CỘNG CHI PHÍ VẬN CHUYỂN</td>`;
    for (let m = 0; m < 12; m++) {
        const cls = m === colHighlight ? 'class="bc-col-active"' : "";
        html += `<td ${cls}>${dinhDangSoBang(tongTheoThang[m])}</td>`;
    }
    html += `<td>${dinhDangSoBang(tongCaNam)}</td><td>${tongCaNam > 0 ? "100%" : "0%"}</td><td>${cpTrenDtCaNam}</td></tr>`;
    const dtTrenDtCaNam = tongDtCaNam > 0 ? "100.0%" : "-";
    html += `<tr style="background:#f0fdf4;color:#14532d;"><td>Tổng doanh thu</td>`;
    for (let m = 0; m < 12; m++) {
        const cls = m === colHighlight ? 'class="bc-col-active"' : "";
        html += `<td ${cls}>${dinhDangSoBang(dtTheoThang[m])}</td>`;
    }
    html += `<td>${dinhDangSoBang(tongDtCaNam)}</td><td>${tongDtCaNam > 0 ? "100%" : "-"}</td><td>${dtTrenDtCaNam}</td></tr>`;
    html += `<tr style="background:#fffbeb;color:#92400e;"><td>Chi phí / Doanh thu</td>`;
    for (let m = 0; m < 12; m++) {
        const cls = m === colHighlight ? 'class="bc-col-active"' : "";
        const dtM = Number(dtTheoThang[m]) || 0;
        const cpM = Number(tongTheoThang[m]) || 0;
        const tyLeM = dtM > 0 ? ((cpM / dtM) * 100).toFixed(1) + "%" : "-";
        html += `<td ${cls}>${tyLeM}</td>`;
    }
    html += `<td>${cpTrenDtCaNam}</td><td>${cpTrenDtCaNam}</td><td>-</td></tr>`;
    tbody.innerHTML = html;

    // 1. Biểu đồ Diễn biến 12 tháng
    const labels12Thang = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"];
    const nganhChon = duLieuNam.nganhChon || chuanHoaNganhVC(nganhHienTai);
    let arrTongAll = Array(12).fill(0);
    let arrTongSon = Array(12).fill(0);
    let arrTongTbvs = Array(12).fill(0);
    if (duLieuBaNganh) {
        arrTongAll = duLieuBaNganh.all?.tongTheoThang || Array(12).fill(0);
        arrTongSon = duLieuBaNganh.son?.tongTheoThang || Array(12).fill(0);
        arrTongTbvs = duLieuBaNganh.tbvs?.tongTheoThang || Array(12).fill(0);
    } else {
        arrTongAll = tongTheoThang;
    }
    let dataSonHienThi = arrTongSon.map((v) => v / 1000000);
    let dataTbvsHienThi = arrTongTbvs.map((v) => v / 1000000);
    let dataAllHienThi = arrTongAll.map((v) => v / 1000000);
    if (nganhChon === "Sơn") {
        dataTbvsHienThi = Array(12).fill(0);
        dataAllHienThi = [...dataSonHienThi];
    } else if (nganhChon === "TBVS") {
        dataSonHienThi = Array(12).fill(0);
        dataAllHienThi = [...dataTbvsHienThi];
    }
    const customDatalabelsChiPhiTrend = {
        id: "customDatalabelsChiPhiTrend",
        afterDatasetsDraw(chart) {
            const { ctx, scales: { x, y } } = chart;
            ctx.save();
            const bottomY = y.getPixelForValue(0);
            ctx.font = "bold 10px Roboto, Arial, sans-serif";
            ctx.textAlign = "center";
            for (let i = 0; i < 12; i++) {
                const xPos = x.getPixelForValue(i);
                const valAll = Number(dataAllHienThi[i] || 0);
                const valSon = Number(dataSonHienThi[i] || 0);
                const valTbvs = Number(dataTbvsHienThi[i] || 0);
                const yTop = Math.min(y.getPixelForValue(valAll), y.getPixelForValue(valSon), y.getPixelForValue(valTbvs));
                ctx.textBaseline = "middle";
                ctx.font = "bold 10.5px Roboto, Arial, sans-serif";
                if (nganhChon === "All") {
                    if (valAll > 0) {
                        ctx.fillStyle = "#d4ac0d";
                        ctx.fillText(Math.round(valAll).toLocaleString("vi-VN"), xPos, yTop - 36);
                    }
                    if (valSon > 0) {
                        ctx.fillStyle = "#3498db";
                        ctx.fillText(Math.round(valSon).toLocaleString("vi-VN"), xPos, yTop - 24);
                    }
                    if (valTbvs > 0) {
                        ctx.fillStyle = "#e74c3c";
                        ctx.fillText(Math.round(valTbvs).toLocaleString("vi-VN"), xPos, yTop - 12);
                    }
                } else if (nganhChon === "Sơn") {
                    if (valSon > 0) {
                        ctx.fillStyle = "#3498db";
                        ctx.fillText(Math.round(valSon).toLocaleString("vi-VN"), xPos, y.getPixelForValue(valSon) - 12);
                    }
                } else if (nganhChon === "TBVS") {
                    if (valTbvs > 0) {
                        ctx.fillStyle = "#e74c3c";
                        ctx.fillText(Math.round(valTbvs).toLocaleString("vi-VN"), xPos, y.getPixelForValue(valTbvs) - 12);
                    }
                }
                ctx.fillStyle = "#ffffff";
                ctx.font = "bold 8.5px Arial, sans-serif";
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                if (nganhChon === "All") {
                    const pctSon = valAll > 0 ? Math.round((valSon / valAll) * 100) : 0;
                    const pctTbvs = valAll > 0 ? 100 - pctSon : 0;
                    const yTopTbvs = y.getPixelForValue(valTbvs);
                    const heightTbvs = bottomY - yTopTbvs;
                    if (valTbvs > 0 && heightTbvs >= 14) ctx.fillText(`${pctTbvs}%`, xPos, yTopTbvs + heightTbvs / 2);
                    const yTopSon = y.getPixelForValue(valSon);
                    if (valSon >= valTbvs) {
                        const visibleHeightSon = yTopTbvs - yTopSon;
                        if (valSon > 0 && visibleHeightSon >= 14) ctx.fillText(`${pctSon}%`, xPos, yTopSon + visibleHeightSon / 2);
                    } else if (bottomY - yTopSon >= 14) {
                        ctx.fillText(`${pctSon}%`, xPos, yTopSon + 8);
                    }
                } else if (nganhChon === "Sơn") {
                    const pctSon = arrTongAll[i] > 0 ? Math.round((arrTongSon[i] / arrTongAll[i]) * 100) : 0;
                    const yTopSon = y.getPixelForValue(valSon);
                    const heightSon = bottomY - yTopSon;
                    if (valSon > 0 && heightSon >= 14) ctx.fillText(`${pctSon}%`, xPos, yTopSon + heightSon / 2);
                } else if (nganhChon === "TBVS") {
                    const pctTbvs = arrTongAll[i] > 0 ? Math.round((arrTongTbvs[i] / arrTongAll[i]) * 100) : 0;
                    const yTopTbvs = y.getPixelForValue(valTbvs);
                    const heightTbvs = bottomY - yTopTbvs;
                    if (valTbvs > 0 && heightTbvs >= 14) ctx.fillText(`${pctTbvs}%`, xPos, yTopTbvs + heightTbvs / 2);
                }
            }
            ctx.restore();
        }
    };
    const ctxTrend = document.getElementById("chartBcVcTrend")?.getContext("2d");
    if (ctxTrend) {
        if (chartVcTrendInstance) chartVcTrendInstance.destroy();
        chartVcTrendInstance = new Chart(ctxTrend, {
            type: "bar",
            data: {
                labels: labels12Thang,
                datasets: [
                    { type: "line", label: "Tổng", data: dataAllHienThi, borderColor: "#f1c40f", backgroundColor: "#f1c40f", borderWidth: 1.5, tension: 0, pointRadius: 0, pointHoverRadius: 0, fill: false, order: 1 },
                    { type: "bar", label: "Ngành TBVS", data: dataTbvsHienThi, backgroundColor: "#e74c3c", borderRadius: 4, borderSkipped: "bottom", barPercentage: 0.6, categoryPercentage: 0.8, grouped: false, order: 2 },
                    { type: "bar", label: "Ngành Sơn", data: dataSonHienThi, backgroundColor: "#3498db", borderRadius: 4, borderSkipped: "bottom", barPercentage: 0.8, categoryPercentage: 0.8, grouped: false, order: 3 }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    x: { grid: { display: false }, ticks: { color: "#94a3b8", font: { size: 12 } } },
                    y: {
                        beginAtZero: true,
                        grace: "35%",
                        grid: { color: "#f0f2f5" },
                        ticks: { color: "#94a3b8", callback: (val) => Math.round(Number(val) || 0).toLocaleString("vi-VN") + "Tr" }
                    }
                },
                plugins: {
                    legend: { display: false },
                    tooltip: { enabled: false },
                    datalabels: { display: false }
                }
            },
            plugins: [customDatalabelsChiPhiTrend]
        });
    }
    const canvasTrendEl = document.getElementById("chartBcVcTrend");
    if (canvasTrendEl && canvasTrendEl.parentElement) {
        let noteEl = document.getElementById("ghiChuPctChartBcVcTrend");
        if (!noteEl) {
            noteEl = document.createElement("div");
            noteEl.id = "ghiChuPctChartBcVcTrend";
            canvasTrendEl.parentElement.insertAdjacentElement("afterend", noteEl);
        }
        let sumTongKy = 0, sumSonKy = 0, sumTbvsKy = 0, textKyNote = "";
        if (thangChon === "ALL") {
            sumTongKy = arrTongAll.reduce((a, b) => a + b, 0);
            sumSonKy = arrTongSon.reduce((a, b) => a + b, 0);
            sumTbvsKy = arrTongTbvs.reduce((a, b) => a + b, 0);
            textKyNote = "Cả năm";
        } else {
            const mIdx = Number(thangChon) - 1;
            sumTongKy = arrTongAll[mIdx] || 0;
            sumSonKy = arrTongSon[mIdx] || 0;
            sumTbvsKy = arrTongTbvs[mIdx] || 0;
            textKyNote = `Tháng ${thangChon}`;
        }
        const pctSonNum = sumTongKy > 0 ? (sumSonKy / sumTongKy) * 100 : 0;
        const pctTbvsNum = sumTongKy > 0 ? Math.max(0, 100 - pctSonNum) : 0;
        const pctSonKy = pctSonNum.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
        const pctTbvsKy = pctTbvsNum.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
        noteEl.style.cssText = "margin-top: 6px; font-size: 11.5px; color: #475569; display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 14px; text-align: center;";
        noteEl.innerHTML = `<span style="display:inline-flex;align-items:center;gap:5px;"><span style="display:inline-block;width:9px;height:9px;background:#f1c40f;border-radius:2px;"></span>Tổng</span><span style="display:inline-flex;align-items:center;gap:5px;"><span style="display:inline-block;width:9px;height:9px;background:#3498db;border-radius:2px;"></span>Sơn (${textKyNote}: ${pctSonKy}%)</span><span style="display:inline-flex;align-items:center;gap:5px;"><span style="display:inline-block;width:9px;height:9px;background:#e74c3c;border-radius:2px;"></span>TBVS (${textKyNote}: ${pctTbvsKy}%)</span>`;
    }

    // 2. Biểu đồ tròn Cơ cấu Chi phí Vận chuyển (3 nhóm)
    const titlePie = document.getElementById("titleChartBcVcPie");
    if (titlePie) {
        titlePie.textContent = thangChon === "ALL" ? "Cơ cấu 3 nhóm (Cả năm)" : `Cơ cấu 3 nhóm (Tháng ${thangChon})`;
    }
    const layTongNhomTheoKy = (arr12) => {
        if (!Array.isArray(arr12)) return 0;
        if (thangChon === "ALL") return arr12.reduce((a, b) => a + (Number(b) || 0), 0);
        return Number(arr12[Number(thangChon) - 1] || 0);
    };
    const layBaNhomTuMaTran = (maTran) => {
        if (!maTran || !Array.isArray(maTran.danhMuc)) return [0, 0, 0];
        const byKey = {};
        maTran.danhMuc.forEach((c) => { byKey[c.key] = layTongNhomTheoKy(c.thang); });
        return [
            (byKey.nhienLieu || 0) + (byKey.phiCauDuong || 0),
            (byKey.luongTaiXe || 0) + (byKey.luongKm || 0) + (byKey.luongSanLuong || 0),
            (byKey.thueXe || 0) + (byKey.dangKiemBaoHiem || 0) + (byKey.suaChuaXe || 0)
        ];
    };
    const tongNhienLieuBot = layTongNhomTheoKy(duLieuNam.nhienLieu) + layTongNhomTheoKy(duLieuNam.phiCauDuong);
    const tongNhanSu = layTongNhomTheoKy(duLieuNam.luongTaiXe) + layTongNhomTheoKy(duLieuNam.luongKm) + layTongNhomTheoKy(duLieuNam.luongSanLuong);
    const tongXe = layTongNhomTheoKy(duLieuNam.thueXe) + layTongNhomTheoKy(duLieuNam.dangKiemBaoHiem) + layTongNhomTheoKy(duLieuNam.suaChuaXe);
    const pieValues = [tongNhienLieuBot, tongNhanSu, tongXe];
    const pieLabels = ["Nhiên liệu / BOT", "Nhân Sự", "Xe"];
    const pieColors = ["#3498db", "#e74c3c", "#f1c40f"];
    let pieSonValues = [0, 0, 0];
    let pieTbvsValues = [0, 0, 0];
    if (duLieuBaNganh?.son && duLieuBaNganh?.tbvs) {
        pieSonValues = layBaNhomTuMaTran(duLieuBaNganh.son);
        pieTbvsValues = layBaNhomTuMaTran(duLieuBaNganh.tbvs);
    } else if (nganhChon === "Sơn") {
        pieSonValues = [...pieValues];
    } else if (nganhChon === "TBVS") {
        pieTbvsValues = [...pieValues];
    }
    const customDatalabelsPieVC = {
        id: "customDatalabelsPieVC",
        afterDatasetsDraw(chart) {
            const { ctx } = chart;
            const meta = chart.getDatasetMeta(0);
            if (!meta || !meta.data) return;
            const total = pieValues.reduce((a, b) => a + (Number(b) || 0), 0);
            if (total <= 0) return;
            ctx.save();
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            meta.data.forEach((arc, idx) => {
                const val = Number(pieValues[idx] || 0);
                if (val <= 0) return;
                const valTr = Math.round(val / 1000000).toLocaleString("vi-VN") + "Tr";
                const pct = ((val / total) * 100).toFixed(1) + "%";
                const valSon = Number(pieSonValues[idx] || 0);
                const valTbvs = Number(pieTbvsValues[idx] || 0);
                const tongNhomHaiNganh = valSon + valTbvs;
                let pctSon = "0.0", pctTbvs = "0.0";
                if (nganhChon === "Sơn") {
                    pctSon = "100.0";
                } else if (nganhChon === "TBVS") {
                    pctTbvs = "100.0";
                } else if (tongNhomHaiNganh > 0) {
                    const pS = (valSon / tongNhomHaiNganh) * 100;
                    pctSon = pS.toFixed(1);
                    pctTbvs = Math.max(0, 100 - Number(pctSon)).toFixed(1);
                }
                const pos = arc.tooltipPosition();
                ctx.fillStyle = idx === 2 ? "#1e293b" : "#ffffff";
                ctx.font = "bold 11px Arial, sans-serif";
                ctx.fillText(valTr, pos.x, pos.y - 18);
                ctx.fillText(pct, pos.x, pos.y - 6);
                ctx.font = "bold 9.5px Arial, sans-serif";
                ctx.fillText(`Sơn: ${pctSon}%`, pos.x, pos.y + 7);
                ctx.fillText(`TBVS: ${pctTbvs}%`, pos.x, pos.y + 18);
            });
            ctx.restore();
        }
    };
    const ctxPie = document.getElementById("chartBcVcPie")?.getContext("2d");
    if (ctxPie) {
        if (chartVcPieInstance) chartVcPieInstance.destroy();
        chartVcPieInstance = new Chart(ctxPie, {
            type: "pie",
            data: { labels: pieLabels, datasets: [{ data: pieValues, backgroundColor: pieColors, borderColor: "#ffffff", borderWidth: 2 }] },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { position: "bottom", labels: { usePointStyle: true, pointStyle: "rectRounded", boxWidth: 12, font: { size: 11 } } },
                    tooltip: { enabled: false },
                    datalabels: { display: false }
                }
            },
            plugins: [customDatalabelsPieVC]
        });
    }

    // 3. Biểu đồ khung 4 nhóm
    const titleBar4 = document.getElementById("titleChartBcVcBar4");
    if (titleBar4) {
        titleBar4.textContent = thangChon === "ALL" ? "Cơ cấu 4 nhóm & Tỷ trọng ngành (Cả năm)" : `Cơ cấu 4 nhóm & Tỷ trọng ngành (Tháng ${thangChon})`;
    }
    const layBonNhomTuMaTran = (maTran) => {
        if (!maTran || !Array.isArray(maTran.danhMuc)) return [0, 0, 0, 0];
        const byKey = {};
        maTran.danhMuc.forEach((c) => { byKey[c.key] = layTongNhomTheoKy(c.thang); });
        return [
            (byKey.thueXe || 0) + (byKey.luongTaiXe || 0) + (byKey.dangKiemBaoHiem || 0) + (byKey.suaChuaXe || 0),
            (byKey.nhienLieu || 0) + (byKey.phiCauDuong || 0),
            byKey.luongKm || 0,
            byKey.luongSanLuong || 0
        ];
    };
    const bar4Labels = ["Định phí", "Dầu / BOT", "Lương km", "Lương SL"];
    const bar4TongAll = [
        layTongNhomTheoKy(duLieuNam.thueXe) + layTongNhomTheoKy(duLieuNam.luongTaiXe) + layTongNhomTheoKy(duLieuNam.dangKiemBaoHiem) + layTongNhomTheoKy(duLieuNam.suaChuaXe),
        layTongNhomTheoKy(duLieuNam.nhienLieu) + layTongNhomTheoKy(duLieuNam.phiCauDuong),
        layTongNhomTheoKy(duLieuNam.luongKm),
        layTongNhomTheoKy(duLieuNam.luongSanLuong)
    ];
    let bar4SonValues = [0, 0, 0, 0];
    let bar4TbvsValues = [0, 0, 0, 0];
    if (duLieuBaNganh?.son && duLieuBaNganh?.tbvs) {
        bar4SonValues = layBonNhomTuMaTran(duLieuBaNganh.son);
        bar4TbvsValues = layBonNhomTuMaTran(duLieuBaNganh.tbvs);
    } else if (nganhChon === "Sơn") {
        bar4SonValues = [...bar4TongAll];
    } else if (nganhChon === "TBVS") {
        bar4TbvsValues = [...bar4TongAll];
    }
    if (nganhChon === "Sơn") bar4TbvsValues = [0, 0, 0, 0];
    else if (nganhChon === "TBVS") bar4SonValues = [0, 0, 0, 0];
    const mauSoTongPhi = tongCP > 0 ? tongCP : bar4TongAll.reduce((a, b) => a + b, 0);
    const canvasBar4 = document.getElementById("chartBcVcBar4");
    const ctxBar4 = canvasBar4?.getContext("2d");
    if (ctxBar4 && canvasBar4) {
        if (chartVcBar4Instance) chartVcBar4Instance.destroy();
        const boxRegions = [];
        let hoverHitBar4 = null;
        const pluginKhung4Nhom = {
            id: "pluginKhung4Nhom",
            afterDraw(chart) {
                const { ctx, chartArea } = chart;
                if (!chartArea) return;
                boxRegions.length = 0;
                const leftLabelW = 148;
                const xStart = chartArea.left + leftLabelW;
                const xEnd = chartArea.right - 8;
                const totalW = Math.max(120, xEnd - xStart);
                const yStart = chartArea.top + 8;
                const yEnd = chartArea.bottom - 8;
                const totalH = Math.max(140, yEnd - yStart);
                const rowGap = 4;
                const nhomPctList = bar4TongAll.map((v) => mauSoTongPhi > 0 ? Math.max(0, Number(v) || 0) / mauSoTongPhi : 0);
                const sumPctNhom = nhomPctList.reduce((a, b) => a + b, 0);
                const usableH = Math.max(80, totalH - rowGap * (bar4Labels.length - 1));
                ctx.save();
                let curY = yStart;
                for (let i = 0; i < bar4Labels.length; i++) {
                    const ratioH = sumPctNhom > 0 ? nhomPctList[i] / sumPctNhom : 1 / bar4Labels.length;
                    const rowH = i === bar4Labels.length - 1 ? Math.max(4, yEnd - curY) : Math.max(4, usableH * ratioH);
                    const valNhom = Math.max(0, Number(bar4TongAll[i] || 0));
                    const valTrStr = Math.round(valNhom / 1000000).toLocaleString("vi-VN") + "tr";
                    const pctNhomStr = (nhomPctList[i] * 100).toFixed(1) + "%";
                    const valSon = Math.max(0, Number(bar4SonValues[i] || 0));
                    const valTbvs = Math.max(0, Number(bar4TbvsValues[i] || 0));
                    const tongHai = valSon + valTbvs;
                    let fracSon = 0.5;
                    if (nganhChon === "Sơn") fracSon = 1;
                    else if (nganhChon === "TBVS") fracSon = 0;
                    else if (tongHai > 0) fracSon = valSon / tongHai;
                    const pctSonStr = (fracSon * 100).toFixed(1) + "%";
                    const pctTbvsStr = ((1 - fracSon) * 100).toFixed(1) + "%";
                    const segGap = fracSon > 0 && fracSon < 1 ? 3 : 0;
                    const wSon = fracSon > 0 ? Math.max(2, (totalW - segGap) * fracSon) : 0;
                    const wTbvs = fracSon < 1 ? Math.max(2, totalW - segGap - wSon) : 0;
                    const anLabelSon = wSon > 0 && !(wSon >= 42 && rowH >= 14);
                    const anLabelTbvs = wTbvs > 0 && !(wTbvs >= 42 && rowH >= 14);
                    ctx.fillStyle = "#1e293b";
                    ctx.font = "bold 11px Roboto, Arial, sans-serif";
                    ctx.textAlign = "right";
                    ctx.textBaseline = "middle";
                    ctx.fillText(`${bar4Labels[i]}: ${valTrStr} (${pctNhomStr})`, xStart - 10, curY + rowH / 2);
                    if (wSon > 0) {
                        ctx.fillStyle = hoverHitBar4?.idx === i ? "#2980b9" : "#3498db";
                        veBoGocRect(ctx, xStart, curY, wSon, rowH, 4);
                        if (!anLabelSon) {
                            ctx.fillStyle = "#ffffff";
                            ctx.font = `bold ${rowH < 22 ? 9.5 : 10.5}px Arial, sans-serif`;
                            ctx.textAlign = "center";
                            ctx.textBaseline = "middle";
                            ctx.fillText(pctSonStr, xStart + wSon / 2, curY + rowH / 2);
                        }
                    }
                    if (wTbvs > 0) {
                        ctx.fillStyle = hoverHitBar4?.idx === i ? "#c0392b" : "#e74c3c";
                        veBoGocRect(ctx, xStart + wSon + segGap, curY, wTbvs, rowH, 4);
                        if (!anLabelTbvs) {
                            ctx.fillStyle = "#ffffff";
                            ctx.font = `bold ${rowH < 22 ? 9.5 : 10.5}px Arial, sans-serif`;
                            ctx.textAlign = "center";
                            ctx.textBaseline = "middle";
                            ctx.fillText(pctTbvsStr, xStart + wSon + segGap + wTbvs / 2, curY + rowH / 2);
                        }
                    }
                    boxRegions.push({ idx: i, x: xStart, y: curY, w: totalW, h: rowH, coLabelAn: anLabelSon || anLabelTbvs, pctSonStr, pctTbvsStr });
                    curY += rowH + rowGap;
                }
                if (hoverHitBar4 && hoverHitBar4.coLabelAn) {
                    const hit = hoverHitBar4;
                    const showSon = hit.pctSonStr !== "0.0%";
                    const showTbvs = hit.pctTbvsStr !== "0.0%";
                    ctx.font = "bold 11px Roboto, Arial, sans-serif";
                    const padX = 8, gapPill = 6, pillH = 22;
                    const pillSonW = showSon ? ctx.measureText(hit.pctSonStr).width + padX * 2 : 0;
                    const pillTbvsW = showTbvs ? ctx.measureText(hit.pctTbvsStr).width + padX * 2 : 0;
                    const totalGroupW = (showSon ? pillSonW : 0) + (showSon && showTbvs ? gapPill : 0) + (showTbvs ? pillTbvsW : 0);
                    let gx = hit.mx + 12;
                    let gy = hit.my - pillH / 2;
                    if (gx + totalGroupW > chart.width - 4) gx = hit.mx - totalGroupW - 12;
                    if (gx < 4) gx = 4;
                    if (gy < 4) gy = 4;
                    if (gy + pillH > chart.height - 4) gy = chart.height - pillH - 4;
                    ctx.textAlign = "center";
                    ctx.textBaseline = "middle";
                    let curX = gx;
                    if (showSon) {
                        ctx.fillStyle = "#3498db";
                        veBoGocRect(ctx, curX, gy, pillSonW, pillH, 4);
                        ctx.fillStyle = "#ffffff";
                        ctx.fillText(hit.pctSonStr, curX + pillSonW / 2, gy + pillH / 2);
                        curX += pillSonW + gapPill;
                    }
                    if (showTbvs) {
                        ctx.fillStyle = "#e74c3c";
                        veBoGocRect(ctx, curX, gy, pillTbvsW, pillH, 4);
                        ctx.fillStyle = "#ffffff";
                        ctx.fillText(hit.pctTbvsStr, curX + pillTbvsW / 2, gy + pillH / 2);
                    }
                }
                ctx.restore();
            }
        };
        canvasBar4.onmousemove = (ev) => {
            const rect = canvasBar4.getBoundingClientRect();
            const mx = ev.clientX - rect.left;
            const my = ev.clientY - rect.top;
            const hit = boxRegions.find((r) => mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h);
            if (hit) {
                hoverHitBar4 = { ...hit, mx, my };
                canvasBar4.style.cursor = "pointer";
            } else {
                hoverHitBar4 = null;
                canvasBar4.style.cursor = "default";
            }
            chartVcBar4Instance?.draw();
        };
        canvasBar4.onmouseleave = () => {
            hoverHitBar4 = null;
            canvasBar4.style.cursor = "default";
            chartVcBar4Instance?.draw();
        };
        chartVcBar4Instance = new Chart(ctxBar4, {
            type: "bar",
            data: { labels: [], datasets: [] },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                animation: false,
                plugins: { legend: { display: false }, datalabels: { display: false }, tooltip: { enabled: false } }
            },
            plugins: [pluginKhung4Nhom]
        });
        const canvasBar4El = document.getElementById("chartBcVcBar4");
        if (canvasBar4El && canvasBar4El.parentElement) {
            let noteBar4El = document.getElementById("ghiChuChartBcVcBar4");
            if (!noteBar4El) {
                noteBar4El = document.createElement("div");
                noteBar4El.id = "ghiChuChartBcVcBar4";
                canvasBar4El.parentElement.insertAdjacentElement("afterend", noteBar4El);
            }
            const tongSonBar4 = bar4SonValues.reduce((a, b) => a + (Number(b) || 0), 0);
            const tongTbvsBar4 = bar4TbvsValues.reduce((a, b) => a + (Number(b) || 0), 0);
            const sonTr = Math.round(tongSonBar4 / 1000000).toLocaleString("vi-VN") + "tr";
            const tbvsTr = Math.round(tongTbvsBar4 / 1000000).toLocaleString("vi-VN") + "tr";
            const dtSonKy = duLieuBaNganh?.son ? layTongNhomTheoKy(duLieuBaNganh.son.doanhThu) : (nganhChon === "Sơn" ? tongDT : 0);
            const dtTbvsKy = duLieuBaNganh?.tbvs ? layTongNhomTheoKy(duLieuBaNganh.tbvs.doanhThu) : (nganhChon === "TBVS" ? tongDT : 0);
            const pctDtSon = dtSonKy > 0 ? ((tongSonBar4 / dtSonKy) * 100).toFixed(1) : "0.0";
            const pctDtTbvs = dtTbvsKy > 0 ? ((tongTbvsBar4 / dtTbvsKy) * 100).toFixed(1) : "0.0";
            const sonDtTr = Math.round(dtSonKy / 1000000).toLocaleString("vi-VN") + "tr";
            const tbvsDtTr = Math.round(dtTbvsKy / 1000000).toLocaleString("vi-VN") + "tr";
            noteBar4El.style.cssText = "margin-top: 6px; font-size: 11.5px; color: #475569; display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 14px;";
            noteBar4El.innerHTML = `<span style="display:inline-flex;align-items:center;gap:5px;"><span style="display:inline-block;width:9px;height:9px;background:#3498db;border-radius:2px;"></span><b>Sơn</b>: ${sonTr} chiếm ${pctDtSon}% DT (${sonDtTr})</span><span style="display:inline-flex;align-items:center;gap:5px;"><span style="display:inline-block;width:9px;height:9px;background:#e74c3c;border-radius:2px;"></span><b>TBVS</b>: ${tbvsTr} chiếm ${pctDtTbvs}% DT (${tbvsDtTr})</span>`;
        }
    }

    // Nếu bảng phân tích AI đang mở sẵn dưới bảng dữ liệu thì tự cập nhật theo bộ lọc mới
    const panelAi = document.getElementById("panelAiPhanTichVC");
    const noiDungAi = document.getElementById("noiDungAiVC");
    const btnCopyAi = document.getElementById("btnCopyAiVC");
    if (panelAi && panelAi.style.display === "block" && noiDungAi) {
        const { nam: namAi, xeChon: xeAi, nganhChon: ngAi } = layThongTinBoLocVaMaTranVC();
        damBaoDuLieuPhanTichVC(namAi, xeAi, ngAi).then(() => {
            if (noiDungAi) noiDungAi.innerHTML = taoBanPhanTichNhanhVC();
            if (btnCopyAi) {
                const hasData = Boolean(layThongTinBoLocVaMaTranVC().maTran);
                btnCopyAi.disabled = !hasData;
                btnCopyAi.style.opacity = hasData ? "1" : "0.5";
            }
        }).catch(() => {
            if (noiDungAi) noiDungAi.innerHTML = taoBanPhanTichNhanhVC();
        });
        if (btnCopyAi) {
            const hasData = Boolean(layThongTinBoLocVaMaTranVC().maTran);
            btnCopyAi.disabled = !hasData;
            btnCopyAi.style.opacity = hasData ? "1" : "0.5";
        }
    }
}

function ganNutXuatPdfVaExcelVC() {
    const btnTai = document.getElementById("btnTaiBaoCaoVC");
    if (!btnTai || !btnTai.parentNode) return;
    if (!document.getElementById("btnXuatPdfBaoCaoVC")) {
        const btnPdf = document.createElement("button");
        btnPdf.id = "btnXuatPdfBaoCaoVC";
        btnPdf.type = "button";
        btnPdf.title = "In / Xuất PDF Bảng Chi Phí Vận Chuyển";
        btnPdf.innerHTML = `<i class="fa-solid fa-file-pdf"></i> PDF`;
        btnPdf.style.cssText = "padding: 8px 12px; border: none; border-radius: 8px; background: #dc2626; color: #fff; font-size: 12.5px; font-weight: 700; cursor: pointer; white-space: nowrap; display: inline-flex; align-items: center; gap: 5px; margin-left: 6px;";
        btnPdf.addEventListener("click", () => window.xuatPdfBaoCaoVC());
        btnTai.parentNode.insertBefore(btnPdf, btnTai.nextSibling);
    }
    const anchorBtn = document.getElementById("btnXuatPdfBaoCaoVC") || btnTai;
    if (!document.getElementById("btnXuatExcelBaoCaoVC")) {
        const btnXlsx = document.createElement("button");
        btnXlsx.id = "btnXuatExcelBaoCaoVC";
        btnXlsx.type = "button";
        btnXlsx.title = "Xuất Excel (.xlsx) 3 Bảng Chi Phí Vận Chuyển trong 1 Sheet";
        btnXlsx.innerHTML = `<i class="fa-solid fa-file-excel"></i> XLSX`;
        btnXlsx.style.cssText = "padding: 8px 12px; border: none; border-radius: 8px; background: #15803d; color: #fff; font-size: 12.5px; font-weight: 700; cursor: pointer; white-space: nowrap; display: inline-flex; align-items: center; gap: 5px; margin-left: 6px;";
        btnXlsx.addEventListener("click", () => window.xuatExcelBaoCaoVC());
        anchorBtn.parentNode.insertBefore(btnXlsx, anchorBtn.nextSibling);
    }
}

function taiThuVienExcelJS() {
    if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
    if (excelJsLoadingPromise) return excelJsLoadingPromise;
    excelJsLoadingPromise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js";
        script.onload = () => window.ExcelJS ? resolve(window.ExcelJS) : reject(new Error("Không khởi tạo được ExcelJS."));
        script.onerror = () => reject(new Error("Không tải được thư viện ExcelJS từ CDN."));
        document.head.appendChild(script);
    });
    return excelJsLoadingPromise;
}

async function layDuLieuBaBangVC(nam, xeChon, nganhChon) {
    const [duLieuChinh, duLieuSon, duLieuTbvs] = await Promise.all([
        taiDuLieuBaoCaoVCTuServer(nam, xeChon, false, nganhChon),
        taiDuLieuBaoCaoVCTuServer(nam, xeChon, false, "Sơn"),
        taiDuLieuBaoCaoVCTuServer(nam, xeChon, false, "TBVS")
    ]);
    return {
        chinh: tongHopMaTranVC(duLieuChinh),
        son: tongHopMaTranVC(duLieuSon),
        tbvs: tongHopMaTranVC(duLieuTbvs)
    };
}

function taoHtmlBangPdfVC(tieuDeBang, maTran, colHighlight, labelTongCong, pageBreakBefore = false) {
    const { danhMuc, tongTheoThang, bienPhiTheoThang, dinhPhiTheoThang } = maTran;
    const tongCaNam = tongTheoThang.reduce((a, b) => a + b, 0);
    const tongBienPhiNam = bienPhiTheoThang.reduce((a, b) => a + b, 0);
    const tongDinhPhiNam = dinhPhiTheoThang.reduce((a, b) => a + b, 0);
    const pctDinhPhiNam = tongCaNam > 0 ? ((tongDinhPhiNam / tongCaNam) * 100).toFixed(1) + "%" : "0.0%";
    const pctBienPhiNam = tongCaNam > 0 ? ((tongBienPhiNam / tongCaNam) * 100).toFixed(1) + "%" : "0.0%";
    const rowsHtml = danhMuc.map((cat) => {
        const sumRow = cat.thang.reduce((a, b) => a + b, 0);
        const tyTrong = tongCaNam > 0 ? ((sumRow / tongCaNam) * 100).toFixed(1) + "%" : "0.0%";
        let cols = "";
        for (let m = 0; m < 12; m++) {
            const cls = m === colHighlight ? "txt-right num-cell col-active" : "txt-right num-cell";
            cols += `<td class="${cls}">${dinhDangSoBang(cat.thang[m])}</td>`;
        }
        return `<tr><td class="txt-left">${cat.ten}</td>${cols}<td class="txt-right num-cell" style="font-weight:bold;">${dinhDangSoBang(sumRow)}</td><td class="txt-right num-cell">${tyTrong}</td></tr>`;
    }).join("");
    let colsDinhPhi = "", colsBienPhi = "", colsTong = "";
    for (let m = 0; m < 12; m++) {
        const activeCls = m === colHighlight ? " col-active" : "";
        colsDinhPhi += `<td class="txt-right num-cell${activeCls}">${dinhDangSoBang(dinhPhiTheoThang[m])}</td>`;
        colsBienPhi += `<td class="txt-right num-cell${activeCls}">${dinhDangSoBang(bienPhiTheoThang[m])}</td>`;
        colsTong += `<td class="txt-right num-cell${activeCls}">${dinhDangSoBang(tongTheoThang[m])}</td>`;
    }
    return `
        <div class="${pageBreakBefore ? "page-break" : ""}">
            <div class="table-section-title">${tieuDeBang}</div>
            <div class="unit-note">Đơn vị tính: Đồng (VNĐ)</div>
            <table>
                <thead>
                    <tr>
                        <th style="width: 22.0%;">HẠNG MỤC CHI PHÍ</th>
                        <th style="width: 5.6%;">T1</th><th style="width: 5.6%;">T2</th><th style="width: 5.6%;">T3</th>
                        <th style="width: 5.6%;">T4</th><th style="width: 5.6%;">T5</th><th style="width: 5.6%;">T6</th>
                        <th style="width: 5.6%;">T7</th><th style="width: 5.6%;">T8</th><th style="width: 5.6%;">T9</th>
                        <th style="width: 5.6%;">T10</th><th style="width: 5.6%;">T11</th><th style="width: 5.6%;">T12</th>
                        <th style="width: 6.8%;">TỔNG CỘNG</th>
                        <th style="width: 4.2%;">TỶ TRỌNG</th>
                    </tr>
                </thead>
                <tbody>
                    ${rowsHtml}
                    <tr class="row-sub-total"><td class="txt-left">CỘNG ĐỊNH PHÍ</td>${colsDinhPhi}<td class="txt-right num-cell">${dinhDangSoBang(tongDinhPhiNam)}</td><td class="txt-right num-cell">${pctDinhPhiNam}</td></tr>
                    <tr class="row-sub-total"><td class="txt-left">CỘNG BIẾN PHÍ</td>${colsBienPhi}<td class="txt-right num-cell">${dinhDangSoBang(tongBienPhiNam)}</td><td class="txt-right num-cell">${pctBienPhiNam}</td></tr>
                    <tr class="row-total"><td class="txt-left">${labelTongCong}</td>${colsTong}<td class="txt-right num-cell">${dinhDangSoBang(tongCaNam)}</td><td class="txt-right num-cell">${tongCaNam > 0 ? "100%" : "0.0%"}</td></tr>
                </tbody>
            </table>
        </div>
    `;
}

export async function xuatPdfBaoCaoVC() {
    const btnPdf = document.getElementById("btnXuatPdfBaoCaoVC");
    const oldHtml = btnPdf ? btnPdf.innerHTML : "";
    if (btnPdf) {
        btnPdf.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i>`;
        btnPdf.disabled = true;
    }
    try {
        khoiTaoBoLocNamVC();
        await taiDanhSachXeVC(false);
        const nam = Number(document.getElementById("bcVcNam")?.value || new Date().getFullYear());
        const thangChon = document.getElementById("bcVcThang")?.value || "ALL";
        const xeChon = document.getElementById("bcVcXe")?.value || "ALL";
        const nganhChon = chuanHoaNganhVC(nganhHienTai);
        const { chinh, son, tbvs } = await layDuLieuBaBangVC(nam, xeChon, nganhChon);
        const colHighlight = thangChon !== "ALL" ? Number(thangChon) - 1 : -1;
        const labelNganh = nganhChon === "Sơn" ? "NGÀNH SƠN" : nganhChon === "TBVS" ? "NGÀNH THIẾT BỊ VỆ SINH (TBVS)" : "TẤT CẢ NGÀNH (SƠN + TBVS)";
        const labelXe = xeChon === "ALL" ? "TẤT CẢ XE" : `XE ${cacheDanhSachXe?.get(xeChon) || xeChon}`;
        const labelKy = thangChon === "ALL" ? `NĂM ${nam}` : `THÁNG ${String(thangChon).padStart(2, "0")}/${nam}`;
        const bangChinhHtml = taoHtmlBangPdfVC(`BÁO CÁO TỔNG HỢP CHI PHÍ VẬN CHUYỂN ${labelKy} — ${labelNganh} (${labelXe})`, chinh, colHighlight, "TỔNG CỘNG CHI PHÍ VẬN CHUYỂN", false);
        const bangSonHtml = taoHtmlBangPdfVC(`BÁO CÁO CHI PHÍ VẬN CHUYỂN ${labelKy} — NGÀNH SƠN (${labelXe})`, son, colHighlight, "TỔNG CỘNG VẬN CHUYỂN — NGÀNH SƠN", true);
        const bangTbvsHtml = taoHtmlBangPdfVC(`BÁO CÁO CHI PHÍ VẬN CHUYỂN ${labelKy} — NGÀNH THIẾT BỊ VỆ SINH (TBVS) (${labelXe})`, tbvs, colHighlight, "TỔNG CỘNG VẬN CHUYỂN — NGÀNH TBVS", true);
        const printWindow = window.open("", "_blank", "width=1280,height=860");
        if (!printWindow) {
            alert("Trình duyệt đang chặn cửa sổ bật lên (Pop-up). Vui lòng cho phép mở Pop-up để xuất PDF!");
            return;
        }
        printWindow.document.write(`
            <!DOCTYPE html>
            <html lang="vi">
            <head>
                <meta charset="UTF-8">
                <title>Báo Cáo Chi Phí Vận Chuyển ${labelKy} - ${labelNganh}</title>
                <style>
                    @page { size: A4 landscape; margin: 9mm 8mm 9mm 8mm; }
                    body { font-family: "Times New Roman", Times, serif; font-size: 11.5px; color: #000; margin: 0; padding: 0; }
                    .company-header { font-weight: bold; font-size: 11.5px; line-height: 1.3; text-align: left; margin-bottom: 6px; }
                    .table-section-title { text-align: center; font-weight: bold; font-size: 14.5px; margin: 4px 0 6px 0; text-transform: uppercase; }
                    .unit-note { text-align: right; font-style: italic; font-size: 10.5px; margin-bottom: 4px; }
                    .page-break { page-break-before: always; break-before: page; }
                    table { width: 100%; border-collapse: collapse; table-layout: fixed; }
                    th, td { border: 1px solid #000; padding: 3.5px 3px; font-size: 9.8px; line-height: 1.2; word-wrap: break-word; }
                    th { background-color: #bfbfbf !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; font-weight: bold; text-align: center; }
                    .txt-left { text-align: left; }
                    .txt-right { text-align: right; }
                    .txt-center { text-align: center; }
                    .col-active { background-color: #fef3c7 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                    .row-sub-total td { background-color: #e5e7eb !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; font-weight: bold; }
                    .row-total td { background-color: #a6a6a6 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; font-weight: bold; font-size: 10.2px; }
                    @media print { .no-print { display: none !important; } }
                </style>
            </head>
            <body>
                <div class="no-print" style="background:#f1f5f9; padding:6px 12px; margin-bottom:10px; border-bottom:1px solid #cbd5e1; display:flex; justify-content:space-between; align-items:center; font-family:Arial,sans-serif;">
                    <span style="font-size:12px; color:#334155;">Báo cáo chi phí vận chuyển <b>${labelKy}</b> — <b>${labelNganh}</b> — <b>${labelXe}</b> (3 bảng)</span>
                    <div style="display:flex; gap:8px;">
                        <button onclick="window.print()" style="background:#dc2626; color:#fff; border:none; padding:5px 12px; border-radius:4px; font-size:12px; font-weight:bold; cursor:pointer;">In / Lưu PDF</button>
                        <button onclick="window.close()" style="background:#334155; color:#fff; border:none; padding:5px 12px; border-radius:4px; font-size:12px; cursor:pointer;">Đóng</button>
                    </div>
                </div>
                <div class="company-header">CÔNG TY CỔ PHẦN VẬT TƯ HẬU GIANG<br>BỘ PHẬN VẬN CHUYỂN & LOGISTICS</div>
                ${bangChinhHtml}
                ${bangSonHtml}
                ${bangTbvsHtml}
            </body>
            </html>
        `);
        printWindow.document.close();
    } catch (err) {
        console.error("Lỗi xuất PDF báo cáo vận chuyển:", err);
        alert("Lỗi khi xuất PDF báo cáo vận chuyển: " + err.message);
    } finally {
        if (btnPdf) {
            btnPdf.innerHTML = oldHtml;
            btnPdf.disabled = false;
        }
    }
}

function ghiKhoiBangVaoSheetExcelVC(ws, startRow, tieuDeKhoi, maTran, colHighlight, labelTongCong) {
    const { danhMuc, tongTheoThang, bienPhiTheoThang, dinhPhiTheoThang } = maTran;
    const tongCaNam = tongTheoThang.reduce((a, b) => a + b, 0);
    const tongBienPhiNam = bienPhiTheoThang.reduce((a, b) => a + b, 0);
    const tongDinhPhiNam = dinhPhiTheoThang.reduce((a, b) => a + b, 0);
    const thinBorder = {
        top: { style: "thin", color: { argb: "FF000000" } },
        left: { style: "thin", color: { argb: "FF000000" } },
        bottom: { style: "thin", color: { argb: "FF000000" } },
        right: { style: "thin", color: { argb: "FF000000" } }
    };
    const fillHeader = { type: "pattern", pattern: "solid", fgColor: { argb: "FFBFBFBF" } };
    const fillSubTotal = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE5E7EB" } };
    const fillTotal = { type: "pattern", pattern: "solid", fgColor: { argb: "FFA6A6A6" } };
    const fillActiveCol = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF3C7" } };
    const numFmtSo = '#,##0;-#,##0;"-"';
    const numFmtPct = "0.0%";
    ws.mergeCells(startRow, 1, startRow, 15);
    const titleCell = ws.getCell(startRow, 1);
    titleCell.value = tieuDeKhoi;
    titleCell.font = { name: "Times New Roman", size: 13, bold: true, color: { argb: "FF000000" } };
    titleCell.alignment = { horizontal: "center", vertical: "middle" };
    ws.getRow(startRow).height = 24;
    const noteRowIdx = startRow + 1;
    ws.mergeCells(noteRowIdx, 1, noteRowIdx, 15);
    const noteCell = ws.getCell(noteRowIdx, 1);
    noteCell.value = "Đơn vị tính: Đồng (VNĐ)";
    noteCell.font = { name: "Times New Roman", size: 10.5, italic: true, color: { argb: "FF000000" } };
    noteCell.alignment = { horizontal: "right", vertical: "middle" };
    ws.getRow(noteRowIdx).height = 18;
    const headerRowIdx = startRow + 2;
    const headers = ["HẠNG MỤC CHI PHÍ", "T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8", "T9", "T10", "T11", "T12", "TỔNG CỘNG", "TỶ TRỌNG"];
    const headerRow = ws.getRow(headerRowIdx);
    headerRow.height = 22;
    headers.forEach((h, idx) => {
        const cell = headerRow.getCell(idx + 1);
        cell.value = h;
        cell.font = { name: "Times New Roman", size: 10, bold: true, color: { argb: "FF000000" } };
        cell.fill = fillHeader;
        cell.border = thinBorder;
        cell.alignment = { horizontal: idx === 0 ? "left" : "center", vertical: "middle", wrapText: true };
    });
    let curRowIdx = headerRowIdx + 1;
    danhMuc.forEach((cat) => {
        const sumRow = cat.thang.reduce((a, b) => a + b, 0);
        const tyTrong = tongCaNam > 0 ? sumRow / tongCaNam : 0;
        const row = ws.getRow(curRowIdx);
        row.height = 19;
        const cTen = row.getCell(1);
        cTen.value = cat.ten;
        cTen.font = { name: "Times New Roman", size: 10, color: { argb: "FF000000" } };
        cTen.border = thinBorder;
        cTen.alignment = { horizontal: "left", vertical: "middle", wrapText: true };
        for (let m = 0; m < 12; m++) {
            const c = row.getCell(m + 2);
            c.value = Math.round(Number(cat.thang[m]) || 0);
            c.numFmt = numFmtSo;
            c.font = { name: "Times New Roman", size: 10, color: { argb: "FF000000" } };
            c.border = thinBorder;
            c.alignment = { horizontal: "right", vertical: "middle" };
            if (m === colHighlight) c.fill = fillActiveCol;
        }
        const cSum = row.getCell(14);
        cSum.value = Math.round(Number(sumRow) || 0);
        cSum.numFmt = numFmtSo;
        cSum.font = { name: "Times New Roman", size: 10, bold: true, color: { argb: "FF000000" } };
        cSum.border = thinBorder;
        cSum.alignment = { horizontal: "right", vertical: "middle" };
        const cPct = row.getCell(15);
        cPct.value = tyTrong;
        cPct.numFmt = numFmtPct;
        cPct.font = { name: "Times New Roman", size: 10, color: { argb: "FF000000" } };
        cPct.border = thinBorder;
        cPct.alignment = { horizontal: "right", vertical: "middle" };
        curRowIdx++;
    });
    const ghiDongTong = (rowIdx, nhan, arrThang, tongNam, pctNam, fillStyle, fontSize = 10) => {
        const row = ws.getRow(rowIdx);
        row.height = 20;
        const cNhan = row.getCell(1);
        cNhan.value = nhan;
        cNhan.font = { name: "Times New Roman", size: fontSize, bold: true, color: { argb: "FF000000" } };
        cNhan.fill = fillStyle;
        cNhan.border = thinBorder;
        cNhan.alignment = { horizontal: "left", vertical: "middle" };
        for (let m = 0; m < 12; m++) {
            const c = row.getCell(m + 2);
            c.value = Math.round(Number(arrThang[m]) || 0);
            c.numFmt = numFmtSo;
            c.font = { name: "Times New Roman", size: fontSize, bold: true, color: { argb: "FF000000" } };
            c.fill = m === colHighlight ? fillActiveCol : fillStyle;
            c.border = thinBorder;
            c.alignment = { horizontal: "right", vertical: "middle" };
        }
        const cTong = row.getCell(14);
        cTong.value = Math.round(Number(tongNam) || 0);
        cTong.numFmt = numFmtSo;
        cTong.font = { name: "Times New Roman", size: fontSize, bold: true, color: { argb: "FF000000" } };
        cTong.fill = fillStyle;
        cTong.border = thinBorder;
        cTong.alignment = { horizontal: "right", vertical: "middle" };
        const cTyTrong = row.getCell(15);
        cTyTrong.value = pctNam;
        cTyTrong.numFmt = numFmtPct;
        cTyTrong.font = { name: "Times New Roman", size: fontSize, bold: true, color: { argb: "FF000000" } };
        cTyTrong.fill = fillStyle;
        cTyTrong.border = thinBorder;
        cTyTrong.alignment = { horizontal: "right", vertical: "middle" };
    };
    ghiDongTong(curRowIdx, "CỘNG ĐỊNH PHÍ", dinhPhiTheoThang, tongDinhPhiNam, tongCaNam > 0 ? tongDinhPhiNam / tongCaNam : 0, fillSubTotal, 10);
    curRowIdx++;
    ghiDongTong(curRowIdx, "CỘNG BIẾN PHÍ", bienPhiTheoThang, tongBienPhiNam, tongCaNam > 0 ? tongBienPhiNam / tongCaNam : 0, fillSubTotal, 10);
    curRowIdx++;
    ghiDongTong(curRowIdx, labelTongCong, tongTheoThang, tongCaNam, tongCaNam > 0 ? 1 : 0, fillTotal, 10.5);
    return curRowIdx + 1;
}

export async function xuatExcelBaoCaoVC() {
    const btnXlsx = document.getElementById("btnXuatExcelBaoCaoVC");
    const oldHtml = btnXlsx ? btnXlsx.innerHTML : "";
    if (btnXlsx) {
        btnXlsx.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i>`;
        btnXlsx.disabled = true;
    }
    try {
        khoiTaoBoLocNamVC();
        await taiDanhSachXeVC(false);
        const ExcelJS = await taiThuVienExcelJS();
        const nam = Number(document.getElementById("bcVcNam")?.value || new Date().getFullYear());
        const thangChon = document.getElementById("bcVcThang")?.value || "ALL";
        const xeChon = document.getElementById("bcVcXe")?.value || "ALL";
        const nganhChon = chuanHoaNganhVC(nganhHienTai);
        const { chinh, son, tbvs } = await layDuLieuBaBangVC(nam, xeChon, nganhChon);
        const colHighlight = thangChon !== "ALL" ? Number(thangChon) - 1 : -1;
        const labelNganh = nganhChon === "Sơn" ? "NGÀNH SƠN" : nganhChon === "TBVS" ? "NGÀNH THIẾT BỊ VỆ SINH (TBVS)" : "TẤT CẢ NGÀNH (SƠN + TBVS)";
        const labelXe = xeChon === "ALL" ? "TẤT CẢ XE" : `XE ${cacheDanhSachXe?.get(xeChon) || xeChon}`;
        const labelKy = thangChon === "ALL" ? `NĂM ${nam}` : `THÁNG ${String(thangChon).padStart(2, "0")}/${nam}`;
        const wb = new ExcelJS.Workbook();
        wb.creator = "HAMACO";
        const ws = wb.addWorksheet("BaoCaoChiPhiVanChuyen", {
            pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 }
        });
        ws.columns = [
            { width: 38 },
            { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 },
            { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 },
            { width: 17 }, { width: 11 }
        ];
        const cHeader = ws.getCell(1, 1);
        cHeader.value = "CÔNG TY CỔ PHẦN VẬT TƯ HẬU GIANG - BỘ PHẬN VẬN CHUYỂN & LOGISTICS";
        cHeader.font = { name: "Times New Roman", size: 11, bold: true, color: { argb: "FF000000" } };
        ws.getRow(1).height = 20;
        let nextRow = 3;
        nextRow = ghiKhoiBangVaoSheetExcelVC(ws, nextRow, `BÁO CÁO TỔNG HỢP CHI PHÍ VẬN CHUYỂN ${labelKy} — ${labelNganh} (${labelXe})`, chinh, colHighlight, "TỔNG CỘNG CHI PHÍ VẬN CHUYỂN");
        nextRow += 1;
        nextRow = ghiKhoiBangVaoSheetExcelVC(ws, nextRow, `BÁO CÁO CHI PHÍ VẬN CHUYỂN ${labelKy} — NGÀNH SƠN (${labelXe})`, son, colHighlight, "TỔNG CỘNG VẬN CHUYỂN — NGÀNH SƠN");
        nextRow += 1;
        ghiKhoiBangVaoSheetExcelVC(ws, nextRow, `BÁO CÁO CHI PHÍ VẬN CHUYỂN ${labelKy} — NGÀNH THIẾT BỊ VỆ SINH (TBVS) (${labelXe})`, tbvs, colHighlight, "TỔNG CỘNG VẬN CHUYỂN — NGÀNH TBVS");
        const buffer = await wb.xlsx.writeBuffer();
        const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        const kySlug = thangChon === "ALL" ? `Nam_${nam}` : `Thang_${String(thangChon).padStart(2, "0")}_${nam}`;
        const nganhSlug = nganhChon === "All" ? "TatCa" : nganhChon === "Sơn" ? "Son" : "TBVS";
        const xeSlug = xeChon === "ALL" ? "TatCaXe" : xeChon;
        a.href = url;
        a.download = `Bao_Cao_Chi_Phi_Van_Chuyen_${kySlug}_${nganhSlug}_${xeSlug}.xlsx`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
        console.error("Lỗi xuất XLSX báo cáo vận chuyển:", err);
        alert("Lỗi khi xuất Excel báo cáo vận chuyển: " + err.message);
    } finally {
        if (btnXlsx) {
            btnXlsx.innerHTML = oldHtml;
            btnXlsx.disabled = false;
        }
    }
}

async function xuLyDoiNamHoacXeVC(batBuocTaiLai = false) {
    const nam = Number(document.getElementById("bcVcNam")?.value || new Date().getFullYear());
    const xeChon = document.getElementById("bcVcXe")?.value || "ALL";
    const nganhChon = chuanHoaNganhVC(nganhHienTai);
    const [duLieuAll, duLieuSon, duLieuTbvs] = await Promise.all([
        taiDuLieuBaoCaoVCTuServer(nam, xeChon, batBuocTaiLai, "All"),
        taiDuLieuBaoCaoVCTuServer(nam, xeChon, batBuocTaiLai, "Sơn"),
        taiDuLieuBaoCaoVCTuServer(nam, xeChon, batBuocTaiLai, "TBVS")
    ]);
    const duLieuBaNganh = {
        all: tongHopMaTranVC(duLieuAll),
        son: tongHopMaTranVC(duLieuSon),
        tbvs: tongHopMaTranVC(duLieuTbvs)
    };
    const duLieuHienTai = nganhChon === "Sơn" ? duLieuSon : nganhChon === "TBVS" ? duLieuTbvs : duLieuAll;
    renderGiaoDienBaoCaoVC(duLieuHienTai, duLieuBaNganh);
}

// --- PHÂN TÍCH SÂU NGAY DƯỚI BẢNG DỮ LIỆU VẬN CHUYỂN ---
function dungDocLoaVC() {
    if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
    }
    loaDangDocKeyVC = null;
    document.querySelectorAll(".btn-loa-ai-vc").forEach((btn) => {
        btn.innerHTML = `<i class="fa-solid fa-volume-high"></i>`;
        btn.style.background = "#e0f2fe";
        btn.style.color = "#0369a1";
        btn.title = "Nghe đọc dòng này";
    });
}

function chuanHoaVanBanDocLoaVC(text) {
    return String(text || "")
        .replace(/đ\/km/gi, " đồng trên ki-lô-mét")
        .replace(/CP\/DT/g, "chi phí trên doanh thu")
        .replace(/TBVS/g, "thiết bị vệ sinh")
        .replace(/BOT/g, "trạm thu phí")
        .replace(/BHXH/g, "bảo hiểm xã hội")
        .replace(/GSHT/g, "giám sát hành trình")
        .replace(/\bkm\b/gi, "ki-lô-mét")
        .replace(/\s+/g, " ")
        .trim();
}

function batTatDocLoaVC(key, btnEl) {
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
        alert("Trình duyệt hiện tại không hỗ trợ phát âm tự động.");
        return;
    }
    const vanBanGoc = danhSachVanBanLoaVC.get(key);
    if (!vanBanGoc) return;
    if (loaDangDocKeyVC === key) {
        dungDocLoaVC();
        return;
    }
    dungDocLoaVC();
    const vanBanDoc = chuanHoaVanBanDocLoaVC(vanBanGoc);
    const utter = new SpeechSynthesisUtterance(vanBanDoc);
    utter.lang = "vi-VN";
    utter.rate = 1.25;
    loaDangDocKeyVC = key;
    if (btnEl) {
        btnEl.innerHTML = `<i class="fa-solid fa-stop"></i>`;
        btnEl.style.background = "#fee2e2";
        btnEl.style.color = "#b91c1c";
        btnEl.title = "Dừng đọc";
    }
    utter.onend = () => {
        if (loaDangDocKeyVC === key) dungDocLoaVC();
    };
    utter.onerror = () => {
        if (loaDangDocKeyVC === key) dungDocLoaVC();
    };
    window.speechSynthesis.speak(utter);
}

function dangOBaoCaoVanChuyen() {
    const tabBaoCao = document.getElementById("bao-cao");
    const panelVc = document.getElementById("panelBaoCaoVC");
    if (!tabBaoCao || !panelVc) return false;
    const tabActive = tabBaoCao.classList.contains("active");
    const panelVisible = window.getComputedStyle(panelVc).display !== "none";
    return tabActive && panelVisible;
}

function capNhatHienThiNutAiVC() {
    const btn = document.getElementById("btnAiPhanTichVC");
    const panel = document.getElementById("panelAiPhanTichVC");
    const show = dangOBaoCaoVanChuyen();
    if (btn) btn.style.display = show ? "inline-flex" : "none";
    if (!show) {
        dungDocLoaVC();
        if (panel) panel.style.display = "none";
    }
}

function layThongTinBoLocVaMaTranVC() {
    const nam = Number(document.getElementById("bcVcNam")?.value || new Date().getFullYear());
    const thangChon = document.getElementById("bcVcThang")?.value || "ALL";
    const xeChon = document.getElementById("bcVcXe")?.value || "ALL";
    const nganhChon = chuanHoaNganhVC(window.nganhHienTai || nganhHienTai || "All");
    const tenXe = xeChon === "ALL" ? "Tất cả xe" : (cacheDanhSachXe?.get(xeChon) || xeChon);
    const dlHienTai = cacheBaoCaoVC.get(`${nam}_${xeChon}_${nganhChon}`);
    const dlSon = cacheBaoCaoVC.get(`${nam}_${xeChon}_Sơn`);
    const dlTbvs = cacheBaoCaoVC.get(`${nam}_${xeChon}_TBVS`);
    const maTran = dlHienTai ? tongHopMaTranVC(dlHienTai) : null;
    const maTranSon = dlSon ? tongHopMaTranVC(dlSon) : null;
    const maTranTbvs = dlTbvs ? tongHopMaTranVC(dlTbvs) : null;
    return { nam, thangChon, xeChon, nganhChon, tenXe, maTran, maTranSon, maTranTbvs };
}

function tinhChiSoTheoKyVC(maTran, thangChon, kmQuyDoiRieng = null, tongDtThamChieu = null) {
    if (!maTran) return null;
    const tongTheoThang = maTran.tongTheoThang;
    const bienPhiTheoThang = maTran.bienPhiTheoThang;
    const dinhPhiTheoThang = maTran.dinhPhiTheoThang;
    const dtTheoThang = maTran.doanhThu;
    const kmTheoThang = maTran.km;
    let tongCP = 0, tongBP = 0, tongDP = 0, tongDT = 0, tongKm = 0;
    if (thangChon === "ALL") {
        tongCP = tongTheoThang.reduce((a, b) => a + b, 0);
        tongBP = bienPhiTheoThang.reduce((a, b) => a + b, 0);
        tongDP = dinhPhiTheoThang.reduce((a, b) => a + b, 0);
        tongDT = dtTheoThang.reduce((a, b) => a + b, 0);
        tongKm = maTran.tongKmPhuongTien || 0;
    } else {
        const idx = Number(thangChon) - 1;
        tongCP = tongTheoThang[idx] || 0;
        tongBP = bienPhiTheoThang[idx] || 0;
        tongDP = dinhPhiTheoThang[idx] || 0;
        tongDT = dtTheoThang[idx] || 0;
        tongKm = kmTheoThang[idx] || 0;
    }
    const km1Chieu = kmQuyDoiRieng !== null ? Math.max(0, Number(kmQuyDoiRieng) || 0) : (tongKm / 2);
    const pctBP = tongCP > 0 ? (tongBP / tongCP) * 100 : 0;
    const pctDP = tongCP > 0 ? (tongDP / tongCP) * 100 : 0;
    const donGiaTongKm = tongKm > 0 ? tongCP / tongKm : 0;
    const donGiaBpKm = tongKm > 0 ? tongBP / tongKm : 0;
    const donGiaDpKm = tongKm > 0 ? tongDP / tongKm : 0;
    const doanhThuKm = km1Chieu > 0 ? tongDT / km1Chieu : 0;
    const chenhLechDtKmVsCpKm = doanhThuKm - donGiaTongKm;
    const pctDT = tongDT > 0 ? (tongCP / tongDT) * 100 : 0;
    const tongDtCoSo = tongDtThamChieu !== null ? Math.max(0, Number(tongDtThamChieu) || 0) : tongDT;
    const pctTongDT = tongDtCoSo > 0 ? (tongCP / tongDtCoSo) * 100 : 0;
    return {
        tongCP,
        tongBP,
        tongDP,
        tongDT,
        tongDtCoSo,
        tongKm,
        km1Chieu,
        pctBP,
        pctDP,
        donGiaTongKm,
        donGiaBpKm,
        donGiaDpKm,
        doanhThuKm,
        chenhLechDtKmVsCpKm,
        pctDT,
        pctTongDT
    };
}

async function damBaoDuLieuPhanTichVC(nam, xeChon, nganhChon) {
    const danhSachCanTai = [];
    const kiemTraThem = (x, ng) => {
        const key = `${nam}_${x}_${ng}`;
        if (!cacheBaoCaoVC.has(key)) danhSachCanTai.push({ x, ng });
    };
    kiemTraThem(xeChon, nganhChon);
    kiemTraThem(xeChon, "Sơn");
    kiemTraThem(xeChon, "TBVS");
    if (xeChon === "ALL" && nganhChon === "All") {
        const dsXe = await taiDanhSachXeVC(false);
        if (dsXe) {
            for (const xeKey of dsXe.keys()) {
                kiemTraThem(xeKey, "All");
            }
        }
    }
    if (danhSachCanTai.length > 0) {
        const batchSize = 3;
        for (let i = 0; i < danhSachCanTai.length; i += batchSize) {
            const batch = danhSachCanTai.slice(i, i + batchSize);
            await Promise.all(batch.map((it) => taiDuLieuBaoCaoVCTuServer(nam, it.x, false, it.ng)));
        }
    }
}

function taoPhanTichSauDataVC() {
    const { nam, thangChon, nganhChon, xeChon, tenXe, maTran, maTranSon, maTranTbvs } = layThongTinBoLocVaMaTranVC();
    if (!maTran) return null;
    const ky = tinhChiSoTheoKyVC(maTran, thangChon);
    const duLieuBaNganh = {
        son: maTranSon,
        tbvs: maTranTbvs
    };
    const { kmChia2Son, kmChia2Tbvs } = tinhKmChia2TheoNganhKy(ky.tongKm, thangChon, nganhChon, duLieuBaNganh, ky.tongDT);
    const sonKy = maTranSon ? tinhChiSoTheoKyVC(maTranSon, thangChon, kmChia2Son, ky.tongDT) : null;
    const tbvsKy = maTranTbvs ? tinhChiSoTheoKyVC(maTranTbvs, thangChon, kmChia2Tbvs, ky.tongDT) : null;
    const tongHaiNganh = (sonKy?.tongCP || 0) + (tbvsKy?.tongCP || 0);
    const pctSon = tongHaiNganh > 0 ? ((sonKy.tongCP / tongHaiNganh) * 100).toFixed(1) : "0.0";
    const pctTbvs = tongHaiNganh > 0 ? ((tbvsKy.tongCP / tongHaiNganh) * 100).toFixed(1) : "0.0";
    const chenhLechSonTbvs = (sonKy?.tongCP || 0) - (tbvsKy?.tongCP || 0);
    let chiTietTungXe = null;
    if (xeChon === "ALL" && nganhChon === "All" && cacheDanhSachXe) {
        chiTietTungXe = [];
        for (const [xKey, xLabel] of cacheDanhSachXe.entries()) {
            const dlX = cacheBaoCaoVC.get(`${nam}_${xKey}_All`);
            if (dlX) {
                const mtX = tongHopMaTranVC(dlX);
                const kyX = tinhChiSoTheoKyVC(mtX, thangChon, null, ky.tongDT);
                if (kyX) chiTietTungXe.push({ xeKey: xKey, xeLabel: xLabel, ...kyX });
            }
        }
        chiTietTungXe.sort((a, b) => b.tongCP - a.tongCP);
    }
    return { nam, thangChon, nganhChon, xeChon, tenXe, ky, sonKy, tbvsKy, pctSon, pctTbvs, chenhLechSonTbvs, chiTietTungXe };
}

function taoDanhGiaLyThuyetVC(info) {
    const { ky, sonKy, tbvsKy, chenhLechSonTbvs, chiTietTungXe, xeChon, nganhChon } = info;
    const danhGia = {
        cauTrucPhi: [],
        donBayKmDt: [],
        soSanhNganh: [],
        tungXe: []
    };
    if (ky.tongCP > 0) {
        if (ky.pctDP >= 45) {
            danhGia.cauTrucPhi.push(
                `Định phí đang chiếm ${ky.pctDP.toFixed(1)}% tổng chi phí (mức khá cao): xe chạy ít hoặc nằm bãi sẽ dồn gánh nặng chi phí cố định (thuê xe, lương vị trí/BHXH, đăng kiểm/bảo hiểm, bảo trì) lên từng chuyến. Hướng đi: tăng vòng quay xe/số chuyến và rà soát xe kém hiệu quả để giảm định phí nhàn rỗi.`
            );
        } else if (ky.pctBP >= 65) {
            danhGia.cauTrucPhi.push(
                `Biến phí đang chiếm ${ky.pctBP.toFixed(1)}% tổng chi phí (nhạy cảm với giá dầu, BOT và lương chuyến/km): thực tế đường bộ thường chịu biến động mạnh từ nhiên liệu và trạm phí. Hướng đi: tối ưu tuyến đường, kiểm soát định mức nhiên liệu/BOT và cơ cấu lại đơn giá lương chuyến/sản lượng.`
            );
        } else {
            danhGia.cauTrucPhi.push(
                `Cơ cấu Định phí (${ky.pctDP.toFixed(1)}%) và Biến phí (${ky.pctBP.toFixed(1)}%) ở trạng thái cân bằng tương đối. Hướng đi: duy trì kỷ luật phân loại hạng mục (đặc biệt các mục gộp như đăng kiểm/bảo hiểm, bảo trì/GSHT) để không làm sai lệch tỷ trọng.`
            );
        }
    }
    if (ky.tongKm > 0 && ky.tongDT > 0) {
        const chenhSign = ky.chenhLechDtKmVsCpKm >= 0 ? "+" : "";
        const chenhText = `${chenhSign}${dinhDangDonGia(ky.chenhLechDtKmVsCpKm)}`;
        if (ky.doanhThuKm < ky.donGiaTongKm) {
            danhGia.donBayKmDt.push(
                `Cảnh báo đòn bẩy: Doanh thu/km tính theo km/2 (${dinhDangDonGia(ky.doanhThuKm)}) đang thấp hơn Tổng CP/km đi về (${dinhDangDonGia(ky.donGiaTongKm)}), chênh lệch ${chenhText}, tỷ lệ CP/DT ở mức ${ky.pctDT.toFixed(1)}%. Thực tế vận tải nếu chạy hàng nhỏ lẻ, giao xa hoặc chạy rỗng chiều về dễ bị hụt biên lợi nhuận. Hướng đi: rà soát đơn giá cước, tăng tỷ lệ lấp đầy xe và gom chuyến/ghép hàng chiều về.`
            );
        } else if (ky.pctDT > 35) {
            danhGia.donBayKmDt.push(
                `Doanh thu/km tính theo km/2 (${dinhDangDonGia(ky.doanhThuKm)}) cao hơn Tổng CP/km đi về (${dinhDangDonGia(ky.donGiaTongKm)}) với chênh lệch ${chenhText}, nhưng CP/DT đạt ${ky.pctDT.toFixed(1)}% (khá nặng cho biên lợi nhuận vận tải). Hướng đi: kéo giảm Biến phí/km (nhiên liệu, BOT, lương km/SL) và trải đều Định phí/km bằng cách tăng km hiệu quả.`
            );
        } else {
            danhGia.donBayKmDt.push(
                `Hiệu quả đòn bẩy khá tích cực: Doanh thu/km tính theo km/2 (${dinhDangDonGia(ky.doanhThuKm)}) vượt Tổng CP/km đi về (${dinhDangDonGia(ky.donGiaTongKm)}) với chênh lệch ${chenhText}, CP/DT ở mức ${ky.pctDT.toFixed(1)}%. Hướng đi: tiếp tục đối chiếu km có cước/tracking với quãng đường thực tế để giữ vững biên lợi nhuận khi giá nhiên liệu biến động.`
            );
        }
    } else {
        danhGia.donBayKmDt.push(
            `Thiếu hoặc bằng 0 dữ liệu km hoặc doanh thu trong kỳ: chưa đủ cơ sở đo đòn bẩy CP/km và CP/DT chính xác. Hướng đi: kiểm tra đồng bộ dữ liệu TUYENDUONG (thanhTien, kmKhachVtracking) trước khi đánh giá hiệu quả.`
        );
    }
    if (sonKy && tbvsKy) {
        const nganhNangHon = chenhLechSonTbvs > 0 ? "Sơn" : chenhLechSonTbvs < 0 ? "TBVS" : null;
        if (nganhNangHon) {
            const nganhThapHon = nganhNangHon === "Sơn" ? "TBVS" : "Sơn";
            const infoCao = nganhNangHon === "Sơn" ? sonKy : tbvsKy;
            const infoThap = nganhNangHon === "Sơn" ? tbvsKy : sonKy;
            danhGia.soSanhNganh.push(
                `Ngành ${nganhNangHon} có tổng chi phí cao hơn ${nganhThapHon} (${dinhDangTienVND(Math.abs(chenhLechSonTbvs))}), với CP/DT của ${nganhNangHon} là ${infoCao.pctDT.toFixed(1)}% so với ${infoThap.pctDT.toFixed(1)}% của ${nganhThapHon}, đồng thời DT/km (km/2) của ${nganhNangHon} là ${dinhDangDonGia(infoCao.doanhThuKm)} so với ${dinhDangDonGia(infoThap.doanhThuKm)} của ${nganhThapHon}. Trong thực tế logistics, Sơn và TBVS khác nhau về trọng lượng, độ cồng kềnh/dễ vỡ và chi phí cầu đường đặc thù. Hướng đi: tối ưu ghép chuyến, tải trọng/khối lượng và chính sách giao hàng riêng cho từng ngành.`
            );
        } else {
            danhGia.soSanhNganh.push(
                `Tổng chi phí giữa ngành Sơn và TBVS đang tương đương nhau. Hướng đi: tiếp tục so sánh riêng CP/DT, DT/km (km/2) và Biến phí/km từng ngành để phát hiện ngành có biên lợi nhuận yếu hơn.`
            );
        }
    }
    if (xeChon === "ALL" && nganhChon === "All" && Array.isArray(chiTietTungXe) && chiTietTungXe.length > 0) {
        const xeCoDuLieu = chiTietTungXe.filter((x) => x.tongCP > 0);
        const xeCpDtCao = [...xeCoDuLieu].filter((x) => x.tongDT > 0).sort((a, b) => b.pctDT - a.pctDT)[0];
        const xeDonGiaCao = [...xeCoDuLieu].filter((x) => x.tongKm > 0).sort((a, b) => b.donGiaTongKm - a.donGiaTongKm)[0];
        const xeKmThapDinhPhiCao = [...xeCoDuLieu].sort((a, b) => b.donGiaDpKm - a.donGiaDpKm)[0];
        const goiY = [];
        if (xeCpDtCao) goiY.push(`CP/DT cao nhất là xe ${xeCpDtCao.xeLabel} (${xeCpDtCao.pctDT.toFixed(1)}%)`);
        if (xeDonGiaCao) goiY.push(`Tổng CP/km cao nhất là xe ${xeDonGiaCao.xeLabel} (${dinhDangDonGia(xeDonGiaCao.donGiaTongKm)})`);
        if (xeKmThapDinhPhiCao) goiY.push(`Định phí/km cao nhất là xe ${xeKmThapDinhPhiCao.xeLabel} (${dinhDangDonGia(xeKmThapDinhPhiCao.donGiaDpKm)})`);
        danhGia.tungXe.push(
            `Xe có tổng chi phí lớn chưa chắc kém hiệu quả nếu chạy nhiều km và tạo doanh thu tốt; ngược lại xe có CP/km hoặc CP/DT cao bất thường cần kiểm tra hao dầu, sửa chữa, chạy rỗng hoặc khai thác ít chuyến. ${goiY.length ? "Điểm cần soi trước: " + goiY.join("; ") + "." : ""} Hướng đi: phân nhóm hiệu quả từng xe để điều tiết tuyến hoặc chuyển sang thuê chuyến linh hoạt khi cần.`
        );
    }
    return danhGia;
}

function taoDanhGiaDonNhoKhiXeNamKhongVC(info, bienLoiNhuanHang = 0.10) {
    const { ky, sonKy, tbvsKy, nganhChon } = info;
    const bpKmThamChieu = ky.donGiaBpKm > 0
        ? ky.donGiaBpKm
        : (nganhChon === "Sơn" ? (sonKy?.donGiaBpKm || 0) : nganhChon === "TBVS" ? (tbvsKy?.donGiaBpKm || 0) : 0);
    const pctLaiHang = (bienLoiNhuanHang * 100).toFixed(0);
    const heSoHoaVon = bienLoiNhuanHang > 0 ? Math.round(1 / bienLoiNhuanHang) : 10;
    const cpChiemTongDtStr = ky.pctTongDT.toFixed(1) + "%";
    if (bpKmThamChieu <= 0) {
        return {
            bpKmThamChieu: 0,
            lines: [
                `Chi phí kỳ hiện đang chiếm ${cpChiemTongDtStr} tổng doanh thu (${dinhDangTienTrieu(ky.tongDT)}). Vì doanh thu là doanh thu hàng hóa (biên lãi gộp ~${pctLaiHang}%), khi xe nằm không chỉ nên cho đi nếu Lãi gộp đơn hàng (${pctLaiHang}% × Doanh thu hàng) lớn hơn Biến phí chuyến — tức Doanh thu hàng tối thiểu phải gấp ${heSoHoaVon} lần Biến phí chuyến.`
            ]
        };
    }
    const bpKmRounded = dinhDangDonGia(bpKmThamChieu);
    const bp100Km = Math.round(bpKmThamChieu * 100);
    const dtHoaVon100Km = Math.round(bp100Km / bienLoiNhuanHang);
    const dtAnToan100Km = Math.round(bp100Km / (bienLoiNhuanHang * 0.6));
    const lines = [
        `Chi phí kỳ đang chiếm ${cpChiemTongDtStr} tổng doanh thu (${dinhDangTienTrieu(ky.tongDT)}). Do doanh thu là doanh thu hàng hóa với biên lãi gộp ~${pctLaiHang}%, xe nằm không chỉ có lợi khi đi nếu (${pctLaiHang}% × Doanh thu hàng) > Biến phí chuyến — tức Doanh thu đơn hàng phải lớn hơn ${heSoHoaVon} lần Biến phí chuyến.`,
        `Theo Biến phí/km hiện tại (${bpKmRounded}): ví dụ chuyến 100 km đi - về tốn biến phí ~${dinhDangTienVND(bp100Km)}, đơn hàng cần tối thiểu ~${dinhDangTienVND(dtHoaVon100Km)} tiền hàng để hòa vốn biến phí chuyến (và nên từ ~${dinhDangTienVND(dtAnToan100Km)} trở lên để biến phí chuyến không vượt quá ${(bienLoiNhuanHang * 60).toFixed(0)}% doanh thu hàng). Dưới ngưỡng này không nên chạy đơn lẻ trừ khi ghép chuyến hoặc giữ khách chiến lược.`
    ];
    return { bpKmThamChieu, lines };
}

function taoVanBanTomTatCopyVC() {
    const info = taoPhanTichSauDataVC();
    if (!info) return "";
    const { nam, thangChon, nganhChon, xeChon, tenXe, ky, sonKy, tbvsKy, pctSon, pctTbvs, chenhLechSonTbvs, chiTietTungXe } = info;
    const danhGia = taoDanhGiaLyThuyetVC(info);
    const donNho = taoDanhGiaDonNhoKhiXeNamKhongVC(info);
    const kyLabel = thangChon === "ALL" ? `Cả năm ${nam}` : `Tháng ${thangChon}/${nam}`;
    const chenhSign = ky.chenhLechDtKmVsCpKm >= 0 ? "+" : "";
    const soSanhNganhText = (sonKy && tbvsKy)
        ? `Sơn: ${dinhDangTienVND(sonKy.tongCP)} (${pctSon}%, CP/km ${dinhDangDonGia(sonKy.donGiaTongKm)}, DT/km [km/2] ${dinhDangDonGia(sonKy.doanhThuKm)}, CP/DT ${sonKy.pctDT.toFixed(1)}%) vs TBVS: ${dinhDangTienVND(tbvsKy.tongCP)} (${pctTbvs}%, CP/km ${dinhDangDonGia(tbvsKy.donGiaTongKm)}, DT/km [km/2] ${dinhDangDonGia(tbvsKy.doanhThuKm)}, CP/DT ${tbvsKy.pctDT.toFixed(1)}%) | Chênh lệch CP (Sơn - TBVS): ${chenhLechSonTbvs >= 0 ? "+" : ""}${dinhDangTienVND(chenhLechSonTbvs)}`
        : "Chưa có đủ dữ liệu so sánh cả 2 ngành Sơn và TBVS";
    const lines = [
        `Hãy phân tích dữ liệu vận chuyển dưới đây (lưu ý: chỉ tiêu Doanh thu/km đang tính theo km/2 một chiều, còn Chi phí/km tính theo km thực tế đi về): chỉ ra điểm bất thường, nguyên nhân chính và đề xuất hành động ưu tiên.`,
        `DỮ LIỆU & PHÂN TÍCH SÂU BÁO CÁO CHI PHÍ VẬN CHUYỂN (BAOCAO-VANCHUYEN)`,
        `- Kỳ phân tích: ${kyLabel} | Ngành: ${nganhChon} | Xe: ${tenXe}`,
        `- Tổng chi phí: ${dinhDangTienVND(ky.tongCP)} | Chi phí chiếm tỷ lệ trên tổng doanh thu: ${ky.pctTongDT.toFixed(1)}% tổng doanh thu (${dinhDangTienTrieu(ky.tongDT)}) | CP/DT kỳ: ${ky.pctDT.toFixed(1)}% | Biến phí: ${dinhDangTienVND(ky.tongBP)} (${ky.pctBP.toFixed(1)}%) | Định phí: ${dinhDangTienVND(ky.tongDP)} (${ky.pctDP.toFixed(1)}%)`,
        `  -> Đánh giá & phương hướng cơ cấu phí: ${danhGia.cauTrucPhi.join(" ")}`,
        `- Hiệu quả đòn bẩy km & doanh thu: Km thực tế ${Math.round(ky.tongKm).toLocaleString("vi-VN")} km (km/2 một chiều: ${Math.round(ky.km1Chieu).toLocaleString("vi-VN")} km) | Tổng CP/km: ${dinhDangDonGia(ky.donGiaTongKm)} (Biến phí/km: ${dinhDangDonGia(ky.donGiaBpKm)}, Định phí/km: ${dinhDangDonGia(ky.donGiaDpKm)}) | Doanh thu: ${dinhDangTienVND(ky.tongDT)} (DT/km [km/2]: ${dinhDangDonGia(ky.doanhThuKm)}, chênh lệch DT/km - CP/km: ${chenhSign}${dinhDangDonGia(ky.chenhLechDtKmVsCpKm)}) | CP/DT: ${ky.pctDT.toFixed(1)}%`,
        `  -> Đánh giá & phương hướng km/doanh thu: ${danhGia.donBayKmDt.join(" ")}`,
        `- So sánh ngành Sơn vs TBVS (${kyLabel}): ${soSanhNganhText}`,
        `  -> Đánh giá & phương hướng Sơn vs TBVS: ${danhGia.soSanhNganh.join(" ")}`,
        `- Quyết định đơn nhỏ khi xe nằm không (Biến phí/km tham chiếu: ${dinhDangDonGia(donNho.bpKmThamChieu)}): ${donNho.lines.join(" ")}`
    ];
    if (xeChon === "ALL" && nganhChon === "All" && chiTietTungXe && chiTietTungXe.length > 0) {
        lines.push(`\n- Phân tích chi tiết riêng từng xe (${kyLabel}):`);
        chiTietTungXe.forEach((x, idx) => {
            const tyTrongXe = ky.tongCP > 0 ? ((x.tongCP / ky.tongCP) * 100).toFixed(1) : "0.0";
            lines.push(`  ${idx + 1}. Xe ${x.xeLabel}: ${dinhDangTienVND(x.tongCP)} (${tyTrongXe}% tổng CP) | Km: ${Math.round(x.tongKm).toLocaleString("vi-VN")} km (km/2: ${Math.round(x.km1Chieu).toLocaleString("vi-VN")} km) | CP/km: ${dinhDangDonGia(x.donGiaTongKm)} (BP/km: ${dinhDangDonGia(x.donGiaBpKm)}, ĐP/km: ${dinhDangDonGia(x.donGiaDpKm)}) | Doanh thu: ${dinhDangTienVND(x.tongDT)} (DT/km [km/2]: ${dinhDangDonGia(x.doanhThuKm)}, CP chiếm ${x.pctDT.toFixed(1)}% DT)`);
        });
        if (danhGia.tungXe.length > 0) {
            lines.push(`  -> Đánh giá & phương hướng từng xe: ${danhGia.tungXe.join(" ")}`);
        }
    }
    return lines.join("\n");
}

function taoBanPhanTichNhanhVC() {
    dungDocLoaVC();
    danhSachVanBanLoaVC.clear();
    const info = taoPhanTichSauDataVC();
    if (!info) {
        return `<div style="color:#64748b;font-size:12px;">Chưa có dữ liệu trong bộ nhớ tạm. Vui lòng bấm nút <b>Tải</b> ở báo cáo vận chuyển trước rồi bấm lại nút <b>AI VC</b>.</div>`;
    }
    const { nam, thangChon, nganhChon, xeChon, tenXe, ky, sonKy, tbvsKy, pctSon, pctTbvs, chenhLechSonTbvs, chiTietTungXe } = info;
    const danhGia = taoDanhGiaLyThuyetVC(info);
    const donNho = taoDanhGiaDonNhoKhiXeNamKhongVC(info);
    const kyLabel = thangChon === "ALL" ? `Cả năm ${nam}` : `Tháng ${thangChon}/${nam}`;
    const chenhSign = ky.chenhLechDtKmVsCpKm >= 0 ? "+" : "";
    const cpChiemTongDtStr = ky.pctTongDT.toFixed(1) + "%";
    let demLoa = 0;
    const taoNutLoaHtml = (vanBan) => {
        const text = String(vanBan || "").trim();
        if (!text) return "";
        demLoa += 1;
        const key = `loa_vc_${demLoa}`;
        danhSachVanBanLoaVC.set(key, text);
        return `<button type="button" class="btn-loa-ai-vc" data-loa-key="${key}" title="Nghe đọc dòng này" style="flex-shrink:0;width:24px;height:24px;border:none;border-radius:999px;background:#e0f2fe;color:#0369a1;font-size:11px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;"><i class="fa-solid fa-volume-high"></i></button>`;
    };
    const renderNhanXetBox = (arrText) => {
        if (!arrText || arrText.length === 0) return "";
        return `
            <div style="margin-top:8px;padding:8px 10px;border-radius:8px;background:#f8fafc;border-left:3px solid #0284c7;color:#334155;font-size:12px;line-height:1.45;">
                ${arrText.map((t) => `<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:4px;"><span style="flex:1;">${t}</span>${taoNutLoaHtml(t)}</div>`).join("")}
            </div>
        `;
    };
    const kmMetricsHtml = `
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;">
            <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:8px 10px;">
                <div style="font-size:11px;color:#64748b;">Tổng CP / km</div>
                <div style="font-size:13px;font-weight:700;color:#0f172a;">${dinhDangDonGia(ky.donGiaTongKm)}</div>
                <div style="font-size:11px;color:#475569;">${Math.round(ky.tongKm).toLocaleString("vi-VN")} km (km/2: ${Math.round(ky.km1Chieu).toLocaleString("vi-VN")})</div>
            </div>
            <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:8px 10px;">
                <div style="font-size:11px;color:#92400e;">Biến phí / km</div>
                <div style="font-size:13px;font-weight:700;color:#b45309;">${dinhDangDonGia(ky.donGiaBpKm)}</div>
                <div style="font-size:11px;color:#78350f;">Tỷ trọng ${ky.pctBP.toFixed(1)}% (${dinhDangTienVND(ky.tongBP)})</div>
            </div>
            <div style="background:#ecfeff;border:1px solid #a5f3fc;border-radius:8px;padding:8px 10px;">
                <div style="font-size:11px;color:#155e75;">Định phí / km</div>
                <div style="font-size:13px;font-weight:700;color:#0e7490;">${dinhDangDonGia(ky.donGiaDpKm)}</div>
                <div style="font-size:11px;color:#164e63;">Tỷ trọng ${ky.pctDP.toFixed(1)}% (${dinhDangTienVND(ky.tongDP)})</div>
            </div>
            <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:8px 10px;">
                <div style="font-size:11px;color:#166534;">Doanh thu / km (km/2)</div>
                <div style="font-size:13px;font-weight:700;color:#15803d;">${dinhDangDonGia(ky.doanhThuKm)}</div>
                <div style="font-size:11px;color:#14532d;">Chênh lệch: ${chenhSign}${dinhDangDonGia(ky.chenhLechDtKmVsCpKm)} · CP/DT ${ky.pctDT.toFixed(1)}%</div>
            </div>
        </div>
        ${renderNhanXetBox(danhGia.donBayKmDt)}
    `;
    let soSanhNganhHtml = "";
    if (sonKy && tbvsKy) {
        const nganhLonHon = chenhLechSonTbvs > 0 ? "Ngành Sơn" : chenhLechSonTbvs < 0 ? "Ngành TBVS" : "Hai ngành tương đương";
        const chenhAbs = dinhDangTienVND(Math.abs(chenhLechSonTbvs));
        const dongChenhLech = `Chênh lệch tổng chi phí (${kyLabel}): ${nganhLonHon} cao hơn ${chenhAbs}.`;
        soSanhNganhHtml = `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;margin-bottom:8px;color:#1e293b;">
                <span>Chênh lệch tổng chi phí (${kyLabel}): <b>${nganhLonHon}</b> cao hơn <b>${chenhAbs}</b>.</span>
                ${taoNutLoaHtml(dongChenhLech)}
            </div>
            <div style="overflow-x:auto;border:1px solid #e2e8f0;border-radius:8px;">
                <table style="width:100%;border-collapse:collapse;font-size:12px;">
                    <thead>
                        <tr style="background:#f1f5f9;color:#334155;text-align:left;">
                            <th style="padding:6px 8px;border-bottom:1px solid #e2e8f0;">Ngành</th>
                            <th style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">Tổng chi phí</th>
                            <th style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">Tỷ trọng</th>
                            <th style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">Biến phí / km</th>
                            <th style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">Định phí / km</th>
                            <th style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">DT / km (km/2)</th>
                            <th style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">CP / DT</th>
                            <th style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:center;width:36px;">Loa</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;font-weight:700;color:#2563eb;">Sơn</td>
                            <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;">${dinhDangTienVND(sonKy.tongCP)}</td>
                            <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">${pctSon}%</td>
                            <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">${dinhDangDonGia(sonKy.donGiaBpKm)}</td>
                            <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">${dinhDangDonGia(sonKy.donGiaDpKm)}</td>
                            <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;color:#15803d;">${dinhDangDonGia(sonKy.doanhThuKm)}</td>
                            <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">${sonKy.pctDT.toFixed(1)}%</td>
                            <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:center;">${taoNutLoaHtml(`Ngành Sơn (${kyLabel}): tổng chi phí ${dinhDangTienVND(sonKy.tongCP)}, chiếm ${pctSon}%, biến phí trên km ${dinhDangDonGia(sonKy.donGiaBpKm)}, định phí trên km ${dinhDangDonGia(sonKy.donGiaDpKm)}, doanh thu trên km một chiều ${dinhDangDonGia(sonKy.doanhThuKm)}, chi phí trên doanh thu ${sonKy.pctDT.toFixed(1)}%.`)}</td>
                        </tr>
                        <tr>
                            <td style="padding:6px 8px;font-weight:700;color:#dc2626;">TBVS</td>
                            <td style="padding:6px 8px;text-align:right;font-weight:700;">${dinhDangTienVND(tbvsKy.tongCP)}</td>
                            <td style="padding:6px 8px;text-align:right;">${pctTbvs}%</td>
                            <td style="padding:6px 8px;text-align:right;">${dinhDangDonGia(tbvsKy.donGiaBpKm)}</td>
                            <td style="padding:6px 8px;text-align:right;">${dinhDangDonGia(tbvsKy.donGiaDpKm)}</td>
                            <td style="padding:6px 8px;text-align:right;font-weight:700;color:#15803d;">${dinhDangDonGia(tbvsKy.doanhThuKm)}</td>
                            <td style="padding:6px 8px;text-align:right;">${tbvsKy.pctDT.toFixed(1)}%</td>
                            <td style="padding:6px 8px;text-align:center;">${taoNutLoaHtml(`Ngành TBVS (${kyLabel}): tổng chi phí ${dinhDangTienVND(tbvsKy.tongCP)}, chiếm ${pctTbvs}%, biến phí trên km ${dinhDangDonGia(tbvsKy.donGiaBpKm)}, định phí trên km ${dinhDangDonGia(tbvsKy.donGiaDpKm)}, doanh thu trên km một chiều ${dinhDangDonGia(tbvsKy.doanhThuKm)}, chi phí trên doanh thu ${tbvsKy.pctDT.toFixed(1)}%.`)}</td>
                        </tr>
                    </tbody>
                </table>
            </div>
            ${renderNhanXetBox(danhGia.soSanhNganh)}
        `;
    } else {
        soSanhNganhHtml = `<div style="color:#64748b;font-size:12px;">Bấm <b>Tải</b> để nạp đầy đủ dữ liệu so sánh giữa ngành Sơn và TBVS.</div>`;
    }
    let chiTietXeHtml = "";
    if (xeChon === "ALL" && nganhChon === "All" && chiTietTungXe && chiTietTungXe.length > 0) {
        const rowsXe = chiTietTungXe.map((x, idx) => {
            const tyTrongXe = ky.tongCP > 0 ? ((x.tongCP / ky.tongCP) * 100).toFixed(1) : "0.0";
            const dongXeDoc = `Hạng ${idx + 1}, xe ${x.xeLabel}: tổng chi phí ${dinhDangTienVND(x.tongCP)}, chiếm ${tyTrongXe}% tổng chi phí, quãng đường ${Math.round(x.tongKm).toLocaleString("vi-VN")} km, tổng chi phí trên km ${dinhDangDonGia(x.donGiaTongKm)}, biến phí trên km ${dinhDangDonGia(x.donGiaBpKm)}, định phí trên km ${dinhDangDonGia(x.donGiaDpKm)}, doanh thu ${dinhDangTienVND(x.tongDT)}, doanh thu trên km một chiều ${dinhDangDonGia(x.doanhThuKm)}, chi phí chiếm ${x.pctDT.toFixed(1)}% doanh thu.`;
            return `
                <tr>
                    <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;font-weight:700;">#${idx + 1} Xe ${x.xeLabel}</td>
                    <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;">${dinhDangTienVND(x.tongCP)}</td>
                    <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">${tyTrongXe}%</td>
                    <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">${Math.round(x.tongKm).toLocaleString("vi-VN")}</td>
                    <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">${dinhDangDonGia(x.donGiaTongKm)}</td>
                    <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">${dinhDangDonGia(x.donGiaBpKm)}</td>
                    <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">${dinhDangDonGia(x.donGiaDpKm)}</td>
                    <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">${dinhDangTienVND(x.tongDT)}</td>
                    <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;color:#15803d;font-weight:600;">${dinhDangDonGia(x.doanhThuKm)}</td>
                    <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">${x.pctDT.toFixed(1)}%</td>
                    <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:center;">${taoNutLoaHtml(dongXeDoc)}</td>
                </tr>
            `;
        }).join("");
        chiTietXeHtml = `
            <div style="border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px;background:#ffffff;margin-top:12px;">
                <div style="font-weight:700;color:#0f172a;margin-bottom:8px;">3. Phân tích chi tiết riêng từng xe (${kyLabel})</div>
                <div style="overflow-x:auto;border:1px solid #e2e8f0;border-radius:8px;">
                    <table style="width:100%;border-collapse:collapse;font-size:12px;">
                        <thead>
                            <tr style="background:#f1f5f9;color:#334155;text-align:left;">
                                <th style="padding:6px 8px;border-bottom:1px solid #e2e8f0;">Phương tiện</th>
                                <th style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">Tổng CP</th>
                                <th style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">Tỷ trọng</th>
                                <th style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">Km</th>
                                <th style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">Tổng CP/km</th>
                                <th style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">Biến phí/km</th>
                                <th style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">Định phí/km</th>
                                <th style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">Doanh thu</th>
                                <th style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">DT/km (km/2)</th>
                                <th style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">CP/DT</th>
                                <th style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:center;width:36px;">Loa</th>
                            </tr>
                        </thead>
                        <tbody>${rowsXe}</tbody>
                    </table>
                </div>
                ${renderNhanXetBox(danhGia.tungXe)}
            </div>
        `;
    }
    const donNhoHtml = `
        <div style="border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px;background:#ffffff;margin-top:12px;">
            <div style="font-weight:700;color:#0f172a;margin-bottom:6px;">4. Quyết định cho xe đi khi có đơn nhỏ (xe đang nằm không)</div>
            ${renderNhanXetBox(donNho.lines)}
        </div>
    `;
    const dongTongQuanCauTruc = `Tổng chi phí ${kyLabel}: ${dinhDangTienVND(ky.tongCP)}, chiếm ${cpChiemTongDtStr} tổng doanh thu (${dinhDangTienTrieu(ky.tongDT)}). Biến phí: ${dinhDangTienVND(ky.tongBP)}, chiếm ${ky.pctBP.toFixed(1)}%. Định phí: ${dinhDangTienVND(ky.tongDP)}, chiếm ${ky.pctDP.toFixed(1)}%.`;
    return `
        <div style="margin-bottom:10px;color:#475569;font-size:12px;">
            Kỳ: <b>${kyLabel}</b> · Ngành đang xem: <b>${nganhChon}</b> · Xe: <b>${tenXe}</b> · Tổng chi phí kỳ: <b>${dinhDangTienVND(ky.tongCP)}</b>
        </div>
        <div style="display:flex;flex-direction:column;gap:12px;">
            <div style="border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px;background:#ffffff;">
                <div style="font-weight:700;color:#0f172a;margin-bottom:6px;">Cấu trúc chi phí & đánh giá định phí / biến phí (${kyLabel})</div>
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;color:#334155;">
                    <span>Tổng chi phí: <b>${dinhDangTienVND(ky.tongCP)}</b> · Biến phí: <b>${dinhDangTienVND(ky.tongBP)}</b> (${ky.pctBP.toFixed(1)}%) · Định phí: <b>${dinhDangTienVND(ky.tongDP)}</b> (${ky.pctDP.toFixed(1)}%)</span>
                    ${taoNutLoaHtml(dongTongQuanCauTruc)}
                </div>
                <div style="margin-top:4px;font-size:12px;color:#0f766e;">
                    Chi phí kỳ chiếm <b>${cpChiemTongDtStr}</b> tổng doanh thu (${dinhDangTienTrieu(ky.tongDT)}) · CP/DT ngành/kỳ: <b>${ky.pctDT.toFixed(1)}%</b>
                </div>
                ${renderNhanXetBox(danhGia.cauTrucPhi)}
            </div>
            <div style="border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px;background:#ffffff;">
                <div style="font-weight:700;color:#0f172a;margin-bottom:6px;">1. So sánh chi phí Sơn vs TBVS (${kyLabel})</div>
                ${soSanhNganhHtml}
            </div>
            <div style="border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px;background:#ffffff;">
                <div style="font-weight:700;color:#0f172a;margin-bottom:8px;">2. Hiệu quả đòn bẩy theo km & doanh thu (${kyLabel})</div>
                ${kmMetricsHtml}
            </div>
            ${chiTietXeHtml}
            ${donNhoHtml}
        </div>
    `;
}

async function saoChepVanBanTomTatVC(btnCopy) {
    const { nam, xeChon, nganhChon } = layThongTinBoLocVaMaTranVC();
    await damBaoDuLieuPhanTichVC(nam, xeChon, nganhChon);
    const text = taoVanBanTomTatCopyVC();
    if (!text) return;
    let thanhCong = false;
    try {
        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(text);
            thanhCong = true;
        }
    } catch (_) {}
    if (!thanhCong) {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        thanhCong = document.execCommand("copy");
        ta.remove();
    }
    if (thanhCong && btnCopy) {
        const oldHtml = btnCopy.innerHTML;
        btnCopy.innerHTML = `<i class="fa-solid fa-check"></i> Đã chép`;
        btnCopy.style.background = "#16a34a";
        setTimeout(() => {
            btnCopy.innerHTML = oldHtml;
            btnCopy.style.background = "#0284c7";
        }, 1600);
    }
}

function khoiTaoNutAiChiChoBaoCaoVC() {
    const panelVc = document.getElementById("panelBaoCaoVC");
    const bangWrap = panelVc?.querySelector(".bc-table-wrap");
    if (!document.getElementById("btnAiPhanTichVC")) {
        const btn = document.createElement("button");
        btn.id = "btnAiPhanTichVC";
        btn.type = "button";
        btn.title = "Hiện bảng phân tích sâu dưới bảng dữ liệu";
        btn.innerHTML = `<i class="fa-solid fa-robot"></i>`;
        btn.style.cssText = `
            display: none;
            position: fixed;
            bottom: 80px;
            right: 18px;
            z-index: 1050;
            padding: 10px 14px;
            border: none;
            border-radius: 999px;
            background: #0082C8;
            color: #ffffff;
            font-size: 12.5px;
            font-weight: 700;
            cursor: pointer;
            align-items: center;
            gap: 6px;
            box-shadow: 0 6px 18px rgba(0, 130, 200, 0.35);
        `;
        document.body.appendChild(btn);
    }
    let panel = document.getElementById("panelAiPhanTichVC");
    if (!panel) {
        panel = document.createElement("div");
        panel.id = "panelAiPhanTichVC";
        panel.style.cssText = `
            display: none;
            margin-top: 14px;
            width: 100%;
            box-sizing: border-box;
            background: #ffffff;
            border: 1px solid #cbd5e1;
            border-radius: 12px;
            padding: 14px;
            box-shadow: 0 4px 14px rgba(15, 23, 42, 0.06);
            color: #0f172a;
            font-size: 12.5px;
        `;
        panel.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;border-bottom:1px solid #e2e8f0;padding-bottom:8px;margin-bottom:10px;flex-wrap:wrap;">
                <strong style="color:#0082C8;">📊 BẢNG PHÂN TÍCH SÂU — BAOCAO-VANCHUYEN</strong>
                <div style="display:flex;align-items:center;gap:6px;">
                    <button id="btnCopyAiVC" type="button" style="border:none;background:#0284c7;color:#fff;padding:5px 10px;border-radius:6px;font-size:11.5px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:5px;">
                        <i class="fa-regular fa-copy"></i> Sao chép
                    </button>
                    <button id="btnDongAiVC" type="button" style="border:1px solid #cbd5e1;background:#f8fafc;color:#475569;padding:4px 9px;border-radius:6px;font-size:11.5px;font-weight:600;cursor:pointer;">Thu gọn</button>
                </div>
            </div>
            <div id="noiDungAiVC"></div>
        `;
    }
    if (panelVc) {
        if (bangWrap && bangWrap.parentNode === panelVc) {
            if (panel.parentNode !== panelVc || panel.previousElementSibling !== bangWrap) {
                bangWrap.insertAdjacentElement("afterend", panel);
            }
        } else if (panel.parentNode !== panelVc) {
            panelVc.appendChild(panel);
        }
    }
    const btn = document.getElementById("btnAiPhanTichVC");
    const btnCopy = document.getElementById("btnCopyAiVC");
    const btnDong = document.getElementById("btnDongAiVC");
    const noiDungContainer = document.getElementById("noiDungAiVC");
    if (noiDungContainer && !noiDungContainer.dataset.boundLoaVc) {
        noiDungContainer.dataset.boundLoaVc = "1";
        noiDungContainer.addEventListener("click", (ev) => {
            const btnLoa = ev.target.closest(".btn-loa-ai-vc");
            if (!btnLoa) return;
            const key = btnLoa.getAttribute("data-loa-key");
            if (key) batTatDocLoaVC(key, btnLoa);
        });
    }
    if (btn && !btn.dataset.boundAiVc) {
        btn.dataset.boundAiVc = "1";
        btn.addEventListener("click", async () => {
            if (!dangOBaoCaoVanChuyen()) {
                capNhatHienThiNutAiVC();
                return;
            }
            const isOpen = panel.style.display === "block";
            if (isOpen) {
                dungDocLoaVC();
                panel.style.display = "none";
                return;
            }
            const noiDungEl = document.getElementById("noiDungAiVC");
            if (noiDungEl) noiDungEl.innerHTML = `<div style="color:#64748b;font-size:12px;display:flex;align-items:center;gap:6px;"><i class="fa-solid fa-spinner fa-spin"></i> Đang tính toán dữ liệu phân tích...</div>`;
            panel.style.display = "block";
            panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
            const { nam, xeChon, nganhChon } = layThongTinBoLocVaMaTranVC();
            try {
                await damBaoDuLieuPhanTichVC(nam, xeChon, nganhChon);
            } catch (err) {
                console.error("Lỗi chuẩn bị dữ liệu phân tích:", err);
            }
            if (noiDungEl) noiDungEl.innerHTML = taoBanPhanTichNhanhVC();
            if (btnCopy) {
                const hasData = Boolean(layThongTinBoLocVaMaTranVC().maTran);
                btnCopy.disabled = !hasData;
                btnCopy.style.opacity = hasData ? "1" : "0.5";
            }
        });
    }
    if (btnCopy && !btnCopy.dataset.boundCopyVc) {
        btnCopy.dataset.boundCopyVc = "1";
        btnCopy.addEventListener("click", () => saoChepVanBanTomTatVC(btnCopy));
    }
    if (btnDong && !btnDong.dataset.boundCloseVc) {
        btnDong.dataset.boundCloseVc = "1";
        btnDong.addEventListener("click", () => {
            dungDocLoaVC();
            panel.style.display = "none";
        });
    }
    document.querySelectorAll(".MENU-DUOI .MENU-item").forEach((item) => {
        if (!item.dataset.boundMenuAiVc) {
            item.dataset.boundMenuAiVc = "1";
            item.addEventListener("click", () => {
                setTimeout(capNhatHienThiNutAiVC, 0);
            });
        }
    });
    capNhatHienThiNutAiVC();
}

window.capNhatHienThiNutAiVC = capNhatHienThiNutAiVC;

window.khoiChayBaoCaoVanChuyen = async function (batBuocTaiLai = false) {
    khoiTaoBoLocNamVC();
    ganNutXuatPdfVaExcelVC();
    khoiTaoNutAiChiChoBaoCaoVC();
    if (!daKhoiTaoSuKienVC) {
        document.getElementById("bcVcNam")?.addEventListener("change", () => xuLyDoiNamHoacXeVC(false));
        document.getElementById("bcVcThang")?.addEventListener("change", () => {
            const nam = Number(document.getElementById("bcVcNam")?.value || new Date().getFullYear());
            const xeChon = document.getElementById("bcVcXe")?.value || "ALL";
            const nganhChon = chuanHoaNganhVC(nganhHienTai);
            const dlAll = cacheBaoCaoVC.get(`${nam}_${xeChon}_All`);
            const dlSon = cacheBaoCaoVC.get(`${nam}_${xeChon}_Sơn`);
            const dlTbvs = cacheBaoCaoVC.get(`${nam}_${xeChon}_TBVS`);
            if (dlAll && dlSon && dlTbvs) {
                const duLieuBaNganh = { all: tongHopMaTranVC(dlAll), son: tongHopMaTranVC(dlSon), tbvs: tongHopMaTranVC(dlTbvs) };
                const duLieuHienTai = nganhChon === "Sơn" ? dlSon : nganhChon === "TBVS" ? dlTbvs : dlAll;
                renderGiaoDienBaoCaoVC(duLieuHienTai, duLieuBaNganh);
            } else {
                xuLyDoiNamHoacXeVC(false);
            }
        });
        document.getElementById("bcVcXe")?.addEventListener("change", () => xuLyDoiNamHoacXeVC(false));
        const xuLyDoiNganh = (e) => {
            nganhHienTai = chuanHoaNganhVC(e.target.value);
            window.nganhHienTai = nganhHienTai;
            const selVcNganh = document.getElementById("bcVcNganh");
            if (selVcNganh && selVcNganh.value !== nganhHienTai) selVcNganh.value = nganhHienTai;
            xuLyDoiNamHoacXeVC(false);
        };
        document.getElementById("boLocNganh")?.addEventListener("change", xuLyDoiNganh);
        document.getElementById("bcVcNganh")?.addEventListener("change", xuLyDoiNganh);
        document.getElementById("btnTaiBaoCaoVC")?.addEventListener("click", () => {
            cacheBaoCaoVC.clear();
            window.khoiChayBaoCaoVanChuyen(true);
        });
        daKhoiTaoSuKienVC = true;
    }
    const dsXeMap = await taiDanhSachXeVC(batBuocTaiLai);
    capNhatDropdownXeVC(dsXeMap);
    await xuLyDoiNamHoacXeVC(batBuocTaiLai);
};

window.xuatPdfBaoCaoVC = xuatPdfBaoCaoVC;
window.xuatExcelBaoCaoVC = xuatExcelBaoCaoVC;
