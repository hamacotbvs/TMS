import { collection, getDocs, query, where, getAggregateFromServer, sum } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const db = window.db;
let cacheDanhSachXe = null;
let cacheRefPhanBoVC = null;
const cacheBaoCaoVC = new Map();
let chartVcTrendInstance = null;
let chartVcPieInstance = null;
let daKhoiTaoSuKienVC = false;
let nganhHienTai = chuanHoaNganhVC(window.nganhHienTai || "All");
window.nganhHienTai = nganhHienTai;

// ================= HÀM TIỆN ÍCH CHUNG =================

function chuanHoaNganhVC(val) {
    const raw = String(val || "All").trim();
    const lower = raw.toLowerCase();
    if (lower === "all" || lower === "tất cả" || lower === "tất cả ngành") return "All";
    if (lower === "sơn" || lower === "ngành sơn" || lower === "son") return "Sơn";
    if (lower === "tbvs" || lower === "ngành tbvs") return "TBVS";
    return raw;
}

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

function loaiBoDau(str) {
    if (!str || typeof str !== "string") return "";
    return str
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/g, "d")
        .replace(/Đ/g, "D")
        .toLowerCase();
}

function chuanHoaKeyTen(str) {
    return loaiBoDau(str || "").replace(/[^a-z0-9]/g, "");
}

function parseDateObj(ngayStr) {
    if (!ngayStr || typeof ngayStr !== "string") return null;
    const clean = ngayStr.trim().split(" ")[0];
    if (!clean) return null;

    if (clean.includes("/")) {
        const parts = clean.split("/");
        if (parts.length === 3) {
            return new Date(Number(parts[2]), Number(parts[1]) - 1, Number(parts[0]));
        }
    } else if (clean.includes("-")) {
        const parts = clean.split("-");
        if (parts.length === 3) {
            if (parts[0].length === 4) {
                return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
            }
            return new Date(Number(parts[2]), Number(parts[1]) - 1, Number(parts[0]));
        }
    }

    const d = new Date(clean);
    return Number.isNaN(d.getTime()) ? null : d;
}

function dinhDangNgayDdMmYyyy(ngayStr) {
    const d = parseDateObj(ngayStr);
    if (!d || Number.isNaN(d.getTime())) return String(ngayStr || "").trim().split(" ")[0];
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
}

// ================= LOGIC TÍNH LƯƠNG KM, PHÍ TỈNH & LƯƠNG SẢN LƯỢNG (THEO PHANBO) =================

function layNgayChuyen(don) {
    const raw =
        don.ngayThangNam ||
        don.batDauGiaoHang ||
        don.ketThucGiaoHang ||
        don.ngayxuatKho ||
        don.ngayXuLy ||
        don._ngayGom ||
        "";
    return dinhDangNgayDdMmYyyy(raw);
}

function coDuLieuGiaoHang(data) {
    if (!data) return false;
    return [
        data.batDauGiaoHang,
        data.ketThucGiaoHang,
        data.kmBatDauGiaoHang,
        data.kmKetThucGiaoHang
    ].some((v) => v !== undefined && v !== null && String(v).trim() !== "");
}

function laDonDaGiao(data) {
    const duyet = data?.duyet ? String(data.duyet).trim() : "";
    if (duyet === "Đã giao hàng" || duyet === "Đang giao hàng") return true;
    if (duyet === "Đã xuất kho" && coDuLieuGiaoHang(data)) return true;
    return false;
}

function layGiaTriKmKetThuc(don) {
    if (!don || don.kmKetThucGiaoHang === undefined || don.kmKetThucGiaoHang === null) return Infinity;
    const s = String(don.kmKetThucGiaoHang).trim();
    if (!s) return Infinity;
    const n = Number(s);
    return Number.isNaN(n) ? Infinity : n;
}

function sapXepDonTheoKmKetThuc(dons) {
    return [...(dons || [])].sort((a, b) => layGiaTriKmKetThuc(a) - layGiaTriKmKetThuc(b));
}

function laySoHopLe(val) {
    if (val === undefined || val === null) return NaN;
    const s = String(val).trim();
    if (!s) return NaN;
    const n = Number(s);
    return Number.isNaN(n) ? NaN : n;
}

function tinhKmDiChuyen(sortedDons) {
    if (!sortedDons || sortedDons.length === 0) return 0;
    const kmBDDau = laySoHopLe(sortedDons[0]?.kmBatDauGiaoHang);
    const kmKTCuoi = laySoHopLe(sortedDons[sortedDons.length - 1]?.kmKetThucGiaoHang);
    if (!Number.isNaN(kmBDDau) && !Number.isNaN(kmKTCuoi)) {
        return kmKTCuoi - kmBDDau;
    }
    return 0;
}

function layKmDauKySau(ptList, bienSo, lastDateObj) {
    if (!lastDateObj || Number.isNaN(lastDateObj.getTime())) return NaN;
    const xeKey = chuanHoaBienSo(bienSo);
    const list = (ptList || [])
        .filter((p) => chuanHoaBienSo(p.bienSo || p.bienKiemSoat || p.id || "") === xeKey)
        .sort((a, b) => (a._dateApDung?.getTime() || 0) - (b._dateApDung?.getTime() || 0));

    const nextCfg = list.find(
        (cfg) => cfg._dateApDung && cfg._dateApDung.getTime() > lastDateObj.getTime()
    );
    return nextCfg ? laySoHopLe(nextCfg.kmDauKy) : NaN;
}

function tinhKmVeChuyen(trip, idx, dsChuyenDayDu, ptList) {
    const sortedDons = trip._sortedDons || [];
    if (sortedDons.length === 0) return 0;

    const kmKTCuoi = laySoHopLe(sortedDons[sortedDons.length - 1]?.kmKetThucGiaoHang);
    if (Number.isNaN(kmKTCuoi)) return 0;

    for (let nextIdx = idx + 1; nextIdx < dsChuyenDayDu.length; nextIdx++) {
        const nextTrip = dsChuyenDayDu[nextIdx];
        if (nextTrip.xeKey !== trip.xeKey) continue;
        const nextDons = nextTrip._sortedDons || [];
        if (nextDons.length === 0) continue;

        const kmBDChuyenSau = laySoHopLe(nextDons[0]?.kmBatDauGiaoHang);
        return Number.isNaN(kmBDChuyenSau) ? 0 : kmBDChuyenSau - kmKTCuoi;
    }

    const kmDauKySau = layKmDauKySau(ptList, trip.bienSo, trip.dateObj);
    return Number.isNaN(kmDauKySau) ? 0 : kmDauKySau - kmKTCuoi;
}

function layNganhTheoKhoXuat(khoXuat) {
    const kho = khoXuat !== undefined && khoXuat !== null ? String(khoXuat).trim() : "";
    if (kho === "41") return "Sơn";
    if (kho === "61" || kho === "69") return "TBVS";
    return "Khác";
}

function layCauHinhPhuongTien(ptList, bienSo, dateObj) {
    const xeKey = chuanHoaBienSo(bienSo);
    const list = (ptList || []).filter(
        (p) => chuanHoaBienSo(p.bienSo || p.bienKiemSoat || p.id || "") === xeKey
    );
    if (list.length === 0) return null;

    list.sort((a, b) => (a._dateApDung?.getTime() || 0) - (b._dateApDung?.getTime() || 0));
    let chosen = list[0];

    if (dateObj && !Number.isNaN(dateObj.getTime())) {
        for (const cfg of list) {
            if (cfg._dateApDung && cfg._dateApDung <= dateObj) {
                chosen = cfg;
            }
        }
    }
    return chosen;
}

function layNguongNoiO(ptList, bienSo, dateObj) {
    const chosen = layCauHinhPhuongTien(ptList, bienSo, dateObj);
    if (!chosen) return 60;
    const noiO = Number(chosen.noiO);
    return Number.isNaN(noiO) ? 60 : noiO;
}

function timCoCauLuong(cocauList, tenNhanVien, dateObj, chucVuYeuCau = "Tài xế") {
    const targetKey = chuanHoaKeyTen(tenNhanVien);
    if (!targetKey || !Array.isArray(cocauList) || cocauList.length === 0) return null;

    const roleKey = chuanHoaKeyTen(chucVuYeuCau);

    const candidates = cocauList.filter((c) => {
        if (roleKey && c.chucVu) {
            const cRole = chuanHoaKeyTen(c.chucVu);
            if (cRole && cRole !== roleKey) return false;
        }
        const cKey = chuanHoaKeyTen(
            c._tenKey || c.tenNhanVien || c.taiXe || c.hoTen || c.tenTaiXe || c.id || ""
        );
        return cKey && (cKey === targetKey || cKey.startsWith(targetKey) || targetKey.startsWith(cKey));
    });

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => (a._dateApDung?.getTime() || 0) - (b._dateApDung?.getTime() || 0));

    let chosen = candidates[0];
    if (dateObj && !Number.isNaN(dateObj.getTime())) {
        for (const item of candidates) {
            if (item._dateApDung && item._dateApDung <= dateObj) {
                chosen = item;
            }
        }
    }
    return chosen;
}

function tinhLuongSanLuongDon(don, cocauTx) {
    if (!don || !cocauTx) return 0;

    const botKg = Number(don.botTretKg) || 0;
    const sonTbvsKg = Number(don.sonTbvsKg) || 0;
    const kho = don.khoXuat !== undefined && don.khoXuat !== null ? String(don.khoXuat).trim() : "";

    const donGiaBot = Number(cocauTx.donGiaBot) || 0;
    const donGiaSon = Number(cocauTx.donGiaSon) || 0;
    const donGiaTBVS = Number(cocauTx.donGiaTBVS ?? cocauTx.donGiaTbvs) || 0;

    let luong = botKg * donGiaBot;
    if (kho === "41") {
        luong += sonTbvsKg * donGiaSon;
    } else if (kho === "61" || kho === "69") {
        luong += sonTbvsKg * donGiaTBVS;
    }

    return luong;
}

function tinhPhiTinhChuyen(trip, kmChuyen, nguongNoiO, dsTaiXe, dsGiaoNhan) {
    const dons = trip.dons || [];
    const khoiLuongKg = dons.reduce((sumKg, d) => {
        const tai = Number(d.tTai);
        if (!Number.isNaN(tai) && d.tTai !== undefined && d.tTai !== null && String(d.tTai).trim() !== "") {
            return sumKg + tai;
        }
        return sumKg + (Number(d.sonTbvsKg) || 0) + (Number(d.botTretKg) || 0);
    }, 0);

    const kmDiVe = Number(kmChuyen) || 0;

    if (typeof window.tinhPhiTinhChuyen === "function") {
        const kq = window.tinhPhiTinhChuyen(
            {
                phuongTien: trip.bienSo,
                kmDiVe,
                khoiLuongKg,
                danhSachTaiXe: dsTaiXe,
                danhSachGiaoNhan: dsGiaoNhan
            },
            "",
            "tat-ca"
        );
        if (kq && typeof kq.tongPhiTinh === "number") {
            return Math.round(kq.tongPhiTinh);
        }
    }

    if (kmDiVe <= nguongNoiO) return 0;
    const phiTx = dsTaiXe.length > 0 ? 30000 : 0;
    let phiGn = 0;
    if (dsGiaoNhan.length > 0) {
        if (khoiLuongKg >= 5000) {
            phiGn = kmDiVe > 120 ? 60000 : 40000;
        } else {
            phiGn = kmDiVe > 120 ? 45000 : 35000;
        }
    }
    return phiTx + phiGn;
}

// ================= TẢI DỮ LIỆU DANH MỤC & CƠ CẤU LƯƠNG =================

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

async function taiDanhSachXeVaCoCauVC(batBuocTaiLai = false) {
    if (!batBuocTaiLai && cacheDanhSachXe && cacheRefPhanBoVC) {
        return { dsXeMap: cacheDanhSachXe, refData: cacheRefPhanBoVC };
    }

    const [snapXe, snapCoCau] = await Promise.all([
        getDocs(collection(db, "PHUONGTIEN")),
        getDocs(collection(db, "COCAU-LUONG"))
    ]);

    const map = new Map();
    const ptList = [];
    snapXe.forEach((docSnap) => {
        const d = docSnap.data() || {};
        const rawBs = d.bienSo || d.bienKiemSoat || docSnap.id;
        const key = chuanHoaBienSo(rawBs);
        if (key) map.set(key, dinhDangBienSoHienThi(rawBs));

        ptList.push({
            id: docSnap.id,
            ...d,
            _dateApDung: parseDateObj(d.ngayApDung) || new Date(2000, 0, 1)
        });
    });

    const cocauList = snapCoCau.docs.map((docSnap) => {
        const data = docSnap.data() || {};
        const docPrefix = docSnap.id.split("_")[0] || docSnap.id;
        return {
            id: docSnap.id,
            ...data,
            _tenKey: data.tenNhanVien || data.taiXe || data.hoTen || data.tenTaiXe || docPrefix,
            _dateApDung: parseDateObj(data.ngayApDung || data.tuNgay) || new Date(2000, 0, 1)
        };
    });

    cacheDanhSachXe = map;
    cacheRefPhanBoVC = { ptList, cocauList };
    return { dsXeMap: cacheDanhSachXe, refData: cacheRefPhanBoVC };
}

// Tính Lương km (gồm lương km + phí tỉnh) và Lương sản lượng 12 tháng theo ngành
function tinhLuongKmVaSanLuongNam(dsDon, refData, namCanLay, xeChon, nganhChon) {
    const luongKm = Array(12).fill(0);
    const luongSanLuong = Array(12).fill(0);

    const tripMap = {};
    (dsDon || []).forEach((don) => {
        if (!laDonDaGiao(don)) return;
        const xe = String(don.phuongTien || "").trim();
        if (!xe || xe.toLowerCase().includes("xe máy")) return;

        const xeKey = chuanHoaBienSo(xe);
        if (xeChon !== "ALL" && xeKey !== xeChon) return;

        const ngayStr = layNgayChuyen(don);
        const dateObj = parseDateObj(ngayStr);
        const soChuyenRaw =
            don.chuyenVtracking !== undefined && don.chuyenVtracking !== null && String(don.chuyenVtracking).trim() !== ""
                ? don.chuyenVtracking
                : (don.chuyen || 1);
        const soChuyen = Number(soChuyenRaw) || 1;
        const key = `${xeKey}___${ngayStr}___${soChuyen}`;

        if (!tripMap[key]) {
            tripMap[key] = {
                key,
                xeKey,
                bienSo: xe,
                ngayStr,
                dateObj,
                soChuyen,
                taiXeSet: new Set(),
                giaoNhanSet: new Set(),
                dons: []
            };
        }

        tripMap[key].dons.push(don);
        if (don.taiXe && String(don.taiXe).trim() !== "") {
            tripMap[key].taiXeSet.add(String(don.taiXe).trim());
        }
        if (don.giaoNhan && String(don.giaoNhan).trim() !== "") {
            tripMap[key].giaoNhanSet.add(String(don.giaoNhan).trim());
        }
    });

    const dsChuyenDayDu = Object.values(tripMap).sort((a, b) => {
        const ta = a.dateObj?.getTime() || 0;
        const tb = b.dateObj?.getTime() || 0;
        if (ta !== tb) return ta - tb;
        if (a.xeKey !== b.xeKey) return a.xeKey.localeCompare(b.xeKey);
        return a.soChuyen - b.soChuyen;
    });

    dsChuyenDayDu.forEach((trip) => {
        trip._sortedDons = sapXepDonTheoKmKetThuc(trip.dons);
        trip._kmDi = tinhKmDiChuyen(trip._sortedDons);
    });

    dsChuyenDayDu.forEach((trip, idx) => {
        trip._kmVe = tinhKmVeChuyen(trip, idx, dsChuyenDayDu, refData.ptList);
        trip._kmChuyen = trip._kmDi + trip._kmVe;
    });

    dsChuyenDayDu.forEach((trip) => {
        const namChuyen = trip.dateObj
            ? trip.dateObj.getFullYear()
            : Number(trip.dons[0]?.nam);
        const thangChuyen = trip.dateObj
            ? trip.dateObj.getMonth() + 1
            : Number(trip.dons[0]?.thang);

        if (namChuyen !== Number(namCanLay) || !thangChuyen || thangChuyen < 1 || thangChuyen > 12) {
            return;
        }
        const idx = thangChuyen - 1;

        const sortedDons = trip._sortedDons || [];
        let taiSon = 0;
        let taiTbvs = 0;
        let luongSanLuongAll = 0;
        let luongSanLuongSon = 0;
        let luongSanLuongTbvs = 0;

        const dsTaiXe = Array.from(trip.taiXeSet);
        const dsGiaoNhan = Array.from(trip.giaoNhanSet);

        sortedDons.forEach((don) => {
            const tai = Number(don.tTai) || 0;
            const nganhDon = layNganhTheoKhoXuat(don.khoXuat);
            if (nganhDon === "Sơn") taiSon += tai;
            else if (nganhDon === "TBVS") taiTbvs += tai;

            const tenTxDon = don.taiXe && String(don.taiXe).trim() !== ""
                ? String(don.taiXe).trim()
                : (dsTaiXe[0] || "");
            const cocauDon = tenTxDon
                ? timCoCauLuong(refData.cocauList, tenTxDon, trip.dateObj, "Tài xế")
                : null;
            const luongDon = tinhLuongSanLuongDon(don, cocauDon);

            luongSanLuongAll += luongDon;
            if (nganhDon === "Sơn") luongSanLuongSon += luongDon;
            else if (nganhDon === "TBVS") luongSanLuongTbvs += luongDon;
        });

        const tongTaiChuyen = taiSon + taiTbvs;
        const noiO = layNguongNoiO(refData.ptList, trip.bienSo, trip.dateObj);
        const isNoiO = trip._kmChuyen <= noiO;
        const cocauTx = timCoCauLuong(refData.cocauList, dsTaiXe[0] || "", trip.dateObj, "Tài xế");

        const donGiaKm = cocauTx
            ? isNoiO
                ? Number(cocauTx.donGiaNoiO ?? cocauTx.donGiaKmNoiO ?? cocauTx.luongKmNoiO) || 0
                : Number(cocauTx.donGiaNgoaiO ?? cocauTx.donGiaKmNgoaiO ?? cocauTx.luongKmNgoaiO) || 0
            : 0;

        const luongKmChuyen = Math.round(trip._kmChuyen * donGiaKm);
        const phiTinhChuyen = tinhPhiTinhChuyen(trip, trip._kmChuyen, noiO, dsTaiXe, dsGiaoNhan);
        const tongLuongKmVaPhiTinh = luongKmChuyen + phiTinhChuyen;

        const tyLeTbvsFrac = tongTaiChuyen > 0 ? taiTbvs / tongTaiChuyen : 0;
        const phanTbvsLuongKm = Math.round(tongLuongKmVaPhiTinh * tyLeTbvsFrac);
        const phanSonLuongKm = Math.max(0, tongLuongKmVaPhiTinh - phanTbvsLuongKm);

        if (nganhChon === "TBVS") {
            luongKm[idx] += phanTbvsLuongKm;
            luongSanLuong[idx] += Math.round(luongSanLuongTbvs);
        } else if (nganhChon === "Sơn") {
            luongKm[idx] += phanSonLuongKm;
            luongSanLuong[idx] += Math.round(luongSanLuongSon);
        } else {
            luongKm[idx] += tongLuongKmVaPhiTinh;
            luongSanLuong[idx] += Math.round(luongSanLuongAll);
        }
    });

    return { luongKm, luongSanLuong };
}

// ================= TẢI DỮ LIỆU BÁO CÁO VẬN CHUYỂN =================

async function taiDuLieuBaoCaoVCTuServer(namCanLay, xeChon = "ALL", batBuocTaiLai = false) {
    const nganhChon = chuanHoaNganhVC(nganhHienTai);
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
    const thueXe = Array(12).fill(0);
    const luongTaiXe = Array(12).fill(0);
    const dangKiemBaoHiem = Array(12).fill(0);
    const suaChuaXe = Array(12).fill(0);
    const doanhThu = Array(12).fill(0);
    const km = Array(12).fill(0);
    let luongKm = Array(12).fill(0);
    let luongSanLuong = Array(12).fill(0);

    const bienSoGoc = xeChon !== "ALL" ? cacheDanhSachXe?.get(xeChon) : null;

    try {
        const { refData } = await taiDanhSachXeVaCoCauVC(batBuocTaiLai);
        const promAgg = [];

        // Vòng lặp 12 tháng lấy dữ liệu định lượng
        for (let thang = 1; thang <= 12; thang++) {

            // 1. NHIENLIEU (Server sum)
            const condsNL = [where("nam", "==", Number(namCanLay)), where("thang", "==", thang)];
            if (nganhChon && nganhChon !== "All") condsNL.push(where("nganh", "==", nganhChon));
            if (bienSoGoc) condsNL.push(where("bienSo", "==", bienSoGoc));
            const qNL = query(collection(db, "NHIENLIEU"), ...condsNL);
            promAgg.push(getAggregateFromServer(qNL, { tong: sum("soTien") }).then((s) => {
                nhienLieu[thang - 1] += s.data().tong || 0;
            }));

            // 2. EPASS (Server sum)
            const condsEpass = [where("nam", "==", Number(namCanLay)), where("thang", "==", thang)];
            if (nganhChon && nganhChon !== "All") condsEpass.push(where("nganh", "==", nganhChon));
            if (bienSoGoc) condsEpass.push(where("bienSo", "==", bienSoGoc));
            const qEpass = query(collection(db, "EPASS"), ...condsEpass);
            promAgg.push(getAggregateFromServer(qEpass, { tong: sum("soTien") }).then((s) => {
                phiCauDuong[thang - 1] += s.data().tong || 0;
            }));

            // 3. BENCAUPHA (Server sum)
            const condsBcp = [where("nam", "==", Number(namCanLay)), where("thang", "==", thang)];
            if (nganhChon && nganhChon !== "All") condsBcp.push(where("nganh", "==", nganhChon));
            if (bienSoGoc) condsBcp.push(where("bienSo", "==", bienSoGoc));
            const qBcp = query(collection(db, "BENCAUPHA"), ...condsBcp);
            promAgg.push(getAggregateFromServer(qBcp, { tong: sum("soTien") }).then((s) => {
                phiCauDuong[thang - 1] += s.data().tong || 0;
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

        // 5. CHIPHI (Lấy chiPhiGoc / tienSon / tienTBVS theo ngành đã chọn)
        const condsChiPhi = [where("nam", "==", Number(namCanLay))];
        if (bienSoGoc) condsChiPhi.push(where("phuongTien", "==", bienSoGoc));
        const qChiPhi = query(collection(db, "CHIPHI"), ...condsChiPhi);
        const promChiPhi = getDocs(qChiPhi).then((snapChiPhi) => {
            snapChiPhi.forEach((docSnap) => {
                const d = docSnap.data();
                const rawThang = Number(d.thang);
                if (!rawThang || rawThang < 1 || rawThang > 12) return;
                const idx = rawThang - 1;
                const tien = layTienChiPhiTheoNganh(d, nganhChon);
                if (tien === 0) return;

                const hm = String(d.hangMuc || d.noiDung || "").trim().toLowerCase();
                if (hm === "thuê xe") {
                    thueXe[idx] += tien;
                } else if (hm === "lương vị trí, phụ cấp tx" || hm === "trích bh, cđ: tx") {
                    luongTaiXe[idx] += tien;
                } else if (hm === "đăng kiểm" || hm === "bảo hiểm xe") {
                    dangKiemBaoHiem[idx] += tien;
                } else if (hm === "bảo trì, bảo dưỡng xe" || hm === "giám sát hành trình") {
                    suaChuaXe[idx] += tien;
                }
            });
        });

        // 6. TUYENDUONG (Chi tiết chuyến để tính Lương km + Phí tỉnh và Lương sản lượng theo ngành)
        const condsTuyenChiTiet = [where("nam", "==", Number(namCanLay))];
        if (bienSoGoc) condsTuyenChiTiet.push(where("phuongTien", "==", bienSoGoc));
        const qTuyenChiTiet = query(collection(db, "TUYENDUONG"), ...condsTuyenChiTiet);
        const promTuyenChiTiet = getDocs(qTuyenChiTiet).then((snapTuyen) => {
            const dsDon = snapTuyen.docs.map((docSnap) => ({ id: docSnap.id, ...(docSnap.data() || {}) }));
            const kqLuong = tinhLuongKmVaSanLuongNam(dsDon, refData, namCanLay, xeChon, nganhChon);
            luongKm = kqLuong.luongKm;
            luongSanLuong = kqLuong.luongSanLuong;
        });

        await Promise.all([...promAgg, promChiPhi, promTuyenChiTiet]);

        const ketQua = {
            thueXe,
            luongTaiXe,
            dangKiemBaoHiem,
            suaChuaXe,
            nhienLieu,
            phiCauDuong,
            luongKm,
            luongSanLuong,
            doanhThu,
            km
        };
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

// ================= RENDER GIAO DIỆN & BIỂU ĐỒ =================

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
    const bangMau = ["#0082C8", "#f59e0b", "#10b981", "#6366f1", "#ef4444", "#64748b", "#06b6d4", "#ec4899"];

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
        daKhoiTaoSuKienVC = true;
    }

    const { dsXeMap } = await taiDanhSachXeVaCoCauVC(batBuocTaiLai);
    capNhatDropdownXeVC(dsXeMap);
    await xuLyDoiNamHoacXeVC(batBuocTaiLai);
};
