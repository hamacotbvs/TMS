import { collection, query, where, getDocs } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const nguongNoiOTheoXe = new Map();
let daTaiNoiO = false;
let thoiDiemTaiNoiO = 0;
const TTL_NOI_O_MS = 30 * 60 * 1000; // 30 phút

// Cache chuyến đã tổng hợp theo từng tháng "YYYY-MM"
const cacheChuyenTheoThang = new Map();
// Cache điều chỉnh theo từng tháng "YYYY-MM"
const cacheDieuChinhTheoThang = new Map();

let danhSachChuyenDaTinhHienTai = [];
let cuaSoInPhiTinh = null;
let thoiGianMoInGanNhat = 0;

function dinhDangTienVnd(soTien) {
    return `${(Number(soTien) || 0).toLocaleString("vi-VN")} đ`;
}

function dinhDangSoNguyenVN(soTien) {
    return (Number(soTien) || 0).toLocaleString("vi-VN");
}

function chuanHoaSoSanhTen(str) {
    if (!str || typeof str !== "string") return "";
    return str
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/g, "d")
        .replace(/Đ/g, "D")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
}

function chuanHoaNgay(ngayStr) {
    if (!ngayStr || typeof ngayStr !== "string") return "";
    return ngayStr.trim().split(" ")[0];
}

function dinhDangNgayDdMmYyyy(ngayStr) {
    if (!ngayStr || typeof ngayStr !== "string") return "";
    const clean = ngayStr.trim().split(" ")[0];
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(clean)) return clean;
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
        const [y, m, d] = clean.split("-");
        return `${d}/${m}/${y}`;
    }
    return clean;
}

function chuanHoaMaPhieuChungTu(maPhieuRaw) {
    let s = String(maPhieuRaw || "").trim();
    if (!s) return "";
    s = s.replace(/-11-26/gi, "");
    s = s.replace(/41-41-XKHG00/gi, "");
    s = s.replace(/^[-_\s]+|[-_\s]+$/g, "");
    if (!s) return "HG";
    if (!/^HG/i.test(s)) {
        s = `HG${s}`;
    }
    return s;
}

function layChungTuPdf(don) {
    if (!don) return "";
    const pxkTrim = don.pxk !== undefined && don.pxk !== null ? String(don.pxk).trim() : "";
    if (pxkTrim !== "" && pxkTrim !== "--") {
        return pxkTrim;
    }
    const maPhieuVal = don.maPhieu || don.id || "";
    return chuanHoaMaPhieuChungTu(maPhieuVal);
}

function coDuLieuGiaoHang(data) {
    if (!data) return false;
    const hasBD = data.batDauGiaoHang !== undefined && data.batDauGiaoHang !== null && String(data.batDauGiaoHang).trim() !== "";
    const hasKT = data.ketThucGiaoHang !== undefined && data.ketThucGiaoHang !== null && String(data.ketThucGiaoHang).trim() !== "";
    const hasKmBD = data.kmBatDauGiaoHang !== undefined && data.kmBatDauGiaoHang !== null && String(data.kmBatDauGiaoHang).trim() !== "";
    const hasKmKT = data.kmKetThucGiaoHang !== undefined && data.kmKetThucGiaoHang !== null && String(data.kmKetThucGiaoHang).trim() !== "";
    return hasBD || hasKT || hasKmBD || hasKmKT;
}

function laDonThuocNhomDaGiao(data) {
    const duyetVal = data && data.duyet ? String(data.duyet).trim() : "";
    if (duyetVal === "Đã giao hàng" || duyetVal === "Đang giao hàng") {
        return true;
    }
    if (duyetVal === "Đã xuất kho" && coDuLieuGiaoHang(data)) {
        return true;
    }
    return false;
}

function layNgayGomNhom(data) {
    let bd = data.batDauGiaoHang ? String(data.batDauGiaoHang).trim() : "";
    let kt = data.ketThucGiaoHang ? String(data.ketThucGiaoHang).trim() : "";
    let xk = data.ngayxuatKho ? String(data.ngayxuatKho).trim() : "";
    let xl = data.ngayXuLy ? String(data.ngayXuLy).trim() : "";
    let rawDate = bd !== "" ? bd : (kt !== "" ? kt : (xk !== "" ? xk : xl));
    let ngayBase = chuanHoaNgay(rawDate);
    return ngayBase || chuanHoaNgay(data.ngayThangNam) || "Chưa xác định";
}

function laySoAnToan(val) {
    if (val === undefined || val === null || String(val).trim() === "") return NaN;
    const num = Number(val);
    return Number.isNaN(num) ? NaN : num;
}

function layVaiTroChon() {
    const el = document.getElementById("filterVaiTroPhiTinh");
    return el ? String(el.value || "tai-xe").trim() : "tai-xe";
}

function layElementBoLocNhanVien() {
    return (
        document.getElementById("filterNhanVienXemPhiTinh") ||
        document.getElementById("filterNhanVienPhiTinh") ||
        document.getElementById("inputNhanVienPhiTinh") ||
        null
    );
}

function capNhatTuyChonNhanVien(allTrips = [], vaiTro = "tai-xe") {
    const el = layElementBoLocNhanVien();
    if (!el || el.tagName !== "SELECT") return;

    const giaTriHienTai = el.value;
    const setTen = new Map();

    allTrips.forEach((trip) => {
        if (vaiTro === "tai-xe" || vaiTro === "tat-ca") {
            (trip.danhSachTaiXe || []).forEach((ten) => {
                const key = chuanHoaSoSanhTen(ten);
                if (key && !setTen.has(key)) setTen.set(key, ten.trim());
            });
        }
        if (vaiTro === "giao-nhan" || vaiTro === "tat-ca") {
            (trip.danhSachGiaoNhan || []).forEach((ten) => {
                const key = chuanHoaSoSanhTen(ten);
                if (key && !setTen.has(key)) setTen.set(key, ten.trim());
            });
        }
    });

    const dsSapXep = Array.from(setTen.values()).sort((a, b) => a.localeCompare(b, "vi"));
    el.innerHTML = `<option value="">Tất cả nhân viên</option>` +
        dsSapXep.map((ten) => `<option value="${ten.replace(/"/g, "&quot;")}">${ten}</option>`).join("");

    if (giaTriHienTai && Array.from(el.options).some((opt) => opt.value === giaTriHienTai)) {
        el.value = giaTriHienTai;
    } else {
        el.value = "";
    }
}

function locDanhSachChuyenTheoVaiTroVaNhanVien(allTrips = [], vaiTro = "tai-xe", tenNhanVienLoc = "") {
    const keyNv = chuanHoaSoSanhTen(tenNhanVienLoc);

    return (allTrips || []).filter((trip) => {
        const dsTx = trip.danhSachTaiXe || [];
        const dsGn = trip.danhSachGiaoNhan || [];
        const khopTx = keyNv ? dsTx.some((t) => chuanHoaSoSanhTen(t).includes(keyNv)) : true;
        const khopGn = keyNv ? dsGn.some((g) => chuanHoaSoSanhTen(g).includes(keyNv)) : true;

        if (vaiTro === "tai-xe") {
            if (dsTx.length === 0) return false;
            return keyNv ? khopTx : true;
        }
        if (vaiTro === "giao-nhan") {
            if (dsGn.length === 0) return false;
            return keyNv ? khopGn : true;
        }
        return keyNv ? (khopTx || khopGn) : true;
    });
}

function layDuLieuTuCacheVanChuyen(thangNum, namNum) {
    const keyThang = `${namNum}-${String(thangNum).padStart(2, "0")}`;
    const thang2So = String(thangNum).padStart(2, "0");

    if (typeof window.layCacheVanChuyenThang === "function") {
        const res = window.layCacheVanChuyenThang(thangNum, namNum);
        if (Array.isArray(res) && res.length > 0) return res;
    }
    if (window.cacheVanChuyenThang instanceof Map && window.cacheVanChuyenThang.has(keyThang)) {
        const res = window.cacheVanChuyenThang.get(keyThang);
        if (Array.isArray(res) && res.length > 0) return res;
    }

    if (Array.isArray(window._cachedVanChuyenData) && window._cachedVanChuyenData.length > 0) {
        const khopThang = window._cachedVanChuyenData.filter((d) => {
            if (!d) return false;
            const t = Number(d.thang);
            const n = Number(d.nam);
            if (t && n) return t === thangNum && n === namNum;
            const ngayStr = String(
                d._ngayGom || d.batDauGiaoHang || d.ketThucGiaoHang || d.ngayxuatKho || d.ngayXuLy || d.ngayThangNam || ""
            );
            return (
                ngayStr.includes(`/${thang2So}/${namNum}`) ||
                ngayStr.startsWith(`${namNum}-${thang2So}`)
            );
        });
        if (khopThang.length > 0) {
            return khopThang;
        }
    }

    return null;
}

export async function taiNguongNoiOPhuongTien(batBuocTaiLai = false) {
    const hetHan = Date.now() - thoiDiemTaiNoiO > TTL_NOI_O_MS;
    if (daTaiNoiO && !batBuocTaiLai && !hetHan) {
        return nguongNoiOTheoXe;
    }
    const db = window.db;
    if (!db) return nguongNoiOTheoXe;

    try {
        const snap = await getDocs(collection(db, "PHUONGTIEN"));
        nguongNoiOTheoXe.clear();
        snap.forEach((docSnap) => {
            const data = docSnap.data() || {};
            const bienSo = String(data.bienSo || docSnap.id || "").trim();
            const noiO = laySoAnToan(data.noiO);
            if (bienSo) {
                nguongNoiOTheoXe.set(bienSo, !Number.isNaN(noiO) ? noiO : 60);
            }
        });
        daTaiNoiO = true;
        thoiDiemTaiNoiO = Date.now();
    } catch (err) {
        console.error("Lỗi tải PHUONGTIEN cho phí tỉnh:", err);
    }

    return nguongNoiOTheoXe;
}

export function layNguongNoiOCuaXe(bienSo) {
    const key = String(bienSo || "").trim();
    if (key && nguongNoiOTheoXe.has(key)) {
        return nguongNoiOTheoXe.get(key);
    }
    return 60;
}

async function layDieuChinhTheoThang(thangNum, namNum, batBuocTaiLai = false) {
    const keyThang = `${namNum}-${String(thangNum).padStart(2, "0")}`;
    if (!batBuocTaiLai && cacheDieuChinhTheoThang.has(keyThang)) {
        return cacheDieuChinhTheoThang.get(keyThang);
    }

    const db = window.db;
    if (!db) return {};

    let dieuChinhSnap;
    try {
        const qDc = query(
            collection(db, "TUYENDUONG-DIEUCHINH"),
            where("nam", "==", namNum),
            where("thang", "==", thangNum)
        );
        dieuChinhSnap = await getDocs(qDc);
    } catch {
        dieuChinhSnap = await getDocs(collection(db, "TUYENDUONG-DIEUCHINH"));
    }

    const dieuChinhMap = {};
    dieuChinhSnap.forEach((dcSnap) => {
        const dcData = dcSnap.data() || {};
        dieuChinhMap[dcSnap.id] = dcData;
        const keyByMaPhieu = dcData.maPhieu ? String(dcData.maPhieu).trim() : "";
        if (keyByMaPhieu) {
            dieuChinhMap[`MP___${keyByMaPhieu}`] = dcData;
        }
    });

    cacheDieuChinhTheoThang.set(keyThang, dieuChinhMap);
    return dieuChinhMap;
}

async function layChuyenTongHopTheoThang(thangNum, namNum, batBuocTaiLai = false) {
    const keyThang = `${namNum}-${String(thangNum).padStart(2, "0")}`;

    const rawCacheVc = !batBuocTaiLai ? layDuLieuTuCacheVanChuyen(thangNum, namNum) : null;
    if (Array.isArray(rawCacheVc) && rawCacheVc.length > 0) {
        const tripsTuCacheVc = tongHopChuyenVaKmDiVe(rawCacheVc);
        cacheChuyenTheoThang.set(keyThang, tripsTuCacheVc);
        return tripsTuCacheVc;
    }

    if (!batBuocTaiLai && cacheChuyenTheoThang.has(keyThang)) {
        return cacheChuyenTheoThang.get(keyThang);
    }

    const db = window.db;
    if (!db) return [];

    const q = query(
        collection(db, "TUYENDUONG"),
        where("nam", "==", namNum),
        where("thang", "==", thangNum)
    );

    const [querySnapshot, dieuChinhMap] = await Promise.all([
        getDocs(q),
        layDieuChinhTheoThang(thangNum, namNum, batBuocTaiLai)
    ]);

    const listData = [];
    querySnapshot.forEach((docSnap) => {
        const data = docSnap.data() || {};
        const maPhieuVal = (data.maPhieu && String(data.maPhieu).trim() !== "")
            ? String(data.maPhieu).trim()
            : docSnap.id;
        const dc = dieuChinhMap[docSnap.id] || dieuChinhMap[`MP___${maPhieuVal}`] || null;

        const mergedData = {
            ...data,
            maPhieu: maPhieuVal,
            ...(dc ? {
                kmBatDauGiaoHang: dc.kmBatDauGiaoHang !== undefined ? dc.kmBatDauGiaoHang : data.kmBatDauGiaoHang,
                kmKetThucGiaoHang: dc.kmKetThucGiaoHang !== undefined ? dc.kmKetThucGiaoHang : data.kmKetThucGiaoHang,
                batDauGiaoHang: dc.batDauGiaoHang !== undefined ? dc.batDauGiaoHang : data.batDauGiaoHang,
                ketThucGiaoHang: dc.ketThucGiaoHang !== undefined ? dc.ketThucGiaoHang : data.ketThucGiaoHang,
                phuongTien: dc.phuongTien !== undefined ? dc.phuongTien : data.phuongTien,
                taiXe: dc.taiXe !== undefined ? dc.taiXe : data.taiXe
            } : {})
        };

        listData.push({
            id: docSnap.id,
            ...mergedData,
            _ngayGom: layNgayGomNhom(mergedData)
        });
    });

    const trips = tongHopChuyenVaKmDiVe(listData);
    cacheChuyenTheoThang.set(keyThang, trips);
    return trips;
}

export function tongHopChuyenVaKmDiVe(rawList = []) {
    const daGiaoDocs = rawList.filter((d) => {
        if (!d || !laDonThuocNhomDaGiao(d)) return false;
        const pt = String(d.phuongTien || "").trim();
        return pt !== "" && pt.toLowerCase() !== "xe máy";
    });

    const mapChuyen = {};
    daGiaoDocs.forEach((data) => {
        const phuongTien = String(data.phuongTien || "").trim();
        const soChuyen = (data.chuyenVtracking !== undefined && data.chuyenVtracking !== null && String(data.chuyenVtracking).trim() !== "")
            ? data.chuyenVtracking
            : 1;
        const ngayGom = data._ngayGom || layNgayGomNhom(data);
        const tripKey = `XE_${phuongTien}_CHUYEN_${soChuyen}_${ngayGom}`;

        if (!mapChuyen[tripKey]) {
            mapChuyen[tripKey] = {
                tripKey,
                phuongTien,
                soChuyen,
                ngay: ngayGom,
                dons: []
            };
        }
        mapChuyen[tripKey].dons.push(data);
    });

    const trips = Object.values(mapChuyen).sort((a, b) => {
        const timeA = a.dons[0]?.batDauGiaoHang || a.dons[0]?.ngayxuatKho || a.dons[0]?.ngayXuLy || "";
        const timeB = b.dons[0]?.batDauGiaoHang || b.dons[0]?.ngayxuatKho || b.dons[0]?.ngayXuLy || "";
        return String(timeA).localeCompare(String(timeB));
    });

    for (let idx = 0; idx < trips.length; idx++) {
        const trip = trips[idx];
        trip.dons.sort((a, b) => String(a.ketThucGiaoHang || "").localeCompare(String(b.ketThucGiaoHang || "")));

        let kmDi = 0;
        let kmVe = 0;

        if (trip.dons.length > 0) {
            const donDau = trip.dons[0];
            const donCuoi = trip.dons[trip.dons.length - 1];
            const kmBDDau = laySoAnToan(donDau.kmBatDauGiaoHang);
            const kmKTCuoi = laySoAnToan(donCuoi.kmKetThucGiaoHang);

            if (!Number.isNaN(kmBDDau) && !Number.isNaN(kmKTCuoi)) {
                kmDi = kmKTCuoi - kmBDDau;
            }

            if (!Number.isNaN(kmKTCuoi)) {
                for (let nextIdx = idx + 1; nextIdx < trips.length; nextIdx++) {
                    const nextTrip = trips[nextIdx];
                    if (nextTrip.phuongTien === trip.phuongTien && nextTrip.dons.length > 0) {
                        const kmBDChuyenSau = laySoAnToan(nextTrip.dons[0].kmBatDauGiaoHang);
                        if (!Number.isNaN(kmBDChuyenSau)) {
                            kmVe = kmBDChuyenSau - kmKTCuoi;
                        }
                        break;
                    }
                }
            }
        }

        let khoiLuongKg = 0;
        const dsKhach = [];
        const dsTuyen = [];
        const dsSoChungTu = [];
        const dsTaiXe = new Map();
        const dsGiaoNhan = new Map();

        trip.dons.forEach((don) => {
            const taiDon = laySoAnToan(don.tTai);
            if (!Number.isNaN(taiDon)) {
                khoiLuongKg += taiDon;
            } else {
                const sonKg = laySoAnToan(don.sonTbvsKg);
                const botKg = laySoAnToan(don.botTretKg);
                khoiLuongKg += (Number.isNaN(sonKg) ? 0 : sonKg) + (Number.isNaN(botKg) ? 0 : botKg);
            }

            const soCt = layChungTuPdf(don);
            if (soCt && !dsSoChungTu.includes(soCt)) {
                dsSoChungTu.push(soCt);
            }

            const khach = String(don.doiTuong || "").trim();
            if (khach && !dsKhach.includes(khach)) {
                dsKhach.push(khach);
            }

            const tuyen = String(don.vungTieuThu || don.thanhPho || don.phuongXa || don.doiTuong || "").trim();
            if (tuyen && !dsTuyen.includes(tuyen)) {
                dsTuyen.push(tuyen);
            }

            const tx = String(don.taiXe || "").trim();
            if (tx) {
                const keyTx = chuanHoaSoSanhTen(tx);
                if (!dsTaiXe.has(keyTx)) dsTaiXe.set(keyTx, tx);
            }

            const gn = String(don.giaoNhan || "").trim();
            if (gn) {
                const keyGn = chuanHoaSoSanhTen(gn);
                if (!dsGiaoNhan.has(keyGn)) dsGiaoNhan.set(keyGn, gn);
            }
        });

        trip.kmDi = kmDi;
        trip.kmVe = kmVe;
        trip.kmDiVe = kmDi + kmVe;
        trip.khoiLuongKg = khoiLuongKg;
        trip.soChungTu = dsSoChungTu.join(", ");
        trip.tenChuyen = dsKhach.join(", ") || `Chuyến ${trip.soChuyen}`;
        trip.tuyenGiao = dsTuyen.join(", ") || trip.tenChuyen;
        trip.danhSachTaiXe = Array.from(dsTaiXe.values());
        trip.danhSachGiaoNhan = Array.from(dsGiaoNhan.values());
        trip.taiXe = trip.danhSachTaiXe.join(", ");
        trip.giaoNhan = trip.danhSachGiaoNhan.join(", ");
    }

    return trips;
}

export function tinhPhiTinhTaiXe(kmDiVe, nguongNoiO = 60) {
    const km = Number(kmDiVe) || 0;
    const nguong = Number(nguongNoiO) || 60;
    return km > nguong ? 30000 : 0;
}

export function tinhPhiTinhGiaoNhan(khoiLuongKg, kmDiVe, nguongNoiO = 60) {
    const kg = Number(khoiLuongKg) || 0;
    const km = Number(kmDiVe) || 0;
    const nguong = Number(nguongNoiO) || 60;
    if (km <= nguong) return 0;
    if (kg >= 5000) {
        return km > 120 ? 60000 : 40000;
    }
    return km > 120 ? 45000 : 35000;
}

export function tinhPhiTinhChuyen(chuyen = {}, tenNhanVienLoc = "", vaiTro = "tat-ca") {
    const kmDiVe = Number(chuyen.kmDiVe) || 0;
    const khoiLuongKg = Number(chuyen.khoiLuongKg) || 0;
    const nguongNoiO = layNguongNoiOCuaXe(chuyen.phuongTien);
    const coDiTinh = kmDiVe > nguongNoiO;

    const soTaiXe = (chuyen.danhSachTaiXe || []).length;
    const soGiaoNhan = (chuyen.danhSachGiaoNhan || []).length;

    const mucPhiTxChuyen = soTaiXe > 0 ? tinhPhiTinhTaiXe(kmDiVe, nguongNoiO) : 0;
    const mucPhiGnChuyen = soGiaoNhan > 0 ? tinhPhiTinhGiaoNhan(khoiLuongKg, kmDiVe, nguongNoiO) : 0;

    const keyLoc = chuanHoaSoSanhTen(tenNhanVienLoc);
    let coVaiTroTx = soTaiXe > 0;
    let coVaiTroGn = soGiaoNhan > 0;

    if (keyLoc) {
        coVaiTroTx = (chuyen.danhSachTaiXe || []).some((t) => chuanHoaSoSanhTen(t).includes(keyLoc));
        coVaiTroGn = (chuyen.danhSachGiaoNhan || []).some((g) => chuanHoaSoSanhTen(g).includes(keyLoc));
    }

    const apDungTx = coVaiTroTx && (vaiTro === "tai-xe" || vaiTro === "tat-ca");
    const apDungGn = coVaiTroGn && (vaiTro === "giao-nhan" || vaiTro === "tat-ca");

    const phiTaiXe = apDungTx ? mucPhiTxChuyen : 0;
    const phiGiaoNhan = apDungGn ? mucPhiGnChuyen : 0;
    const chucDanhApDung = [
        ...(apDungTx ? ["Tài xế"] : []),
        ...(apDungGn ? ["Giao nhận"] : [])
    ].join(", ");

    return {
        nguongNoiO,
        kmDiVe,
        khoiLuongKg,
        coDiTinh,
        apDungTx,
        apDungGn,
        chucDanhApDung,
        phiTaiXe,
        phiGiaoNhan,
        phiApDung: phiTaiXe + phiGiaoNhan,
        tongPhiTinh: mucPhiTxChuyen + mucPhiGnChuyen
    };
}

export function inPdfBangKePhiTinh() {
    const nowMs = Date.now();
    if (nowMs - thoiGianMoInGanNhat < 500) {
        return;
    }
    thoiGianMoInGanNhat = nowMs;

    const thangVal = (document.getElementById("thangXemPhiTinh")?.value || "").trim();
    const vaiTro = layVaiTroChon();
    const nvLocRaw = (layElementBoLocNhanVien()?.value || "").trim();

    if (!thangVal || !/^\d{4}-\d{2}$/.test(thangVal)) {
        alert("Vui lòng chọn tháng năm trước khi in PDF!");
        return;
    }

    const [namStr, thangStr] = thangVal.split("-");
    const namNum = parseInt(namStr, 10);
    const thangNum = parseInt(thangStr, 10);
    const thang2So = String(thangNum).padStart(2, "0");

    const rows = danhSachChuyenDaTinhHienTai.filter((item) => (Number(item?.ketQua?.phiApDung) || 0) > 0);
    const tenNhanVienHienThi = nvLocRaw || "Tất cả nhân viên";

    let chucDanhHienThi = "Tài xế";
    if (vaiTro === "tai-xe") {
        chucDanhHienThi = "Tài xế";
    } else if (vaiTro === "giao-nhan") {
        chucDanhHienThi = "Giao nhận";
    } else {
        const setCd = new Set();
        rows.forEach((r) => {
            if (r.ketQua.apDungTx) setCd.add("Tài xế");
            if (r.ketQua.apDungGn) setCd.add("Giao nhận");
        });
        chucDanhHienThi = setCd.size > 0 ? Array.from(setCd).join(", ") : "Tài xế, Giao nhận";
    }

    const tongChiPhi = rows.reduce((sum, item) => sum + (Number(item.ketQua.phiApDung) || 0), 0);

    const rowsHtml = rows.map((item, idx) => {
        const { trip, ketQua } = item;
        const ngayGiao = dinhDangNgayDdMmYyyy(trip.ngay);
        const soChungTuStr = trip.soChungTu || "";
        const ghiChuStr = `${ketQua.kmDiVe.toLocaleString("vi-VN")}km - ${ketQua.khoiLuongKg.toLocaleString("vi-VN")}kg`;

        return `
            <tr>
                <td class="col-stt">${idx + 1}</td>
                <td class="col-ngay">${ngayGiao}</td>
                <td class="col-xe">${trip.phuongTien}</td>
                <td class="col-tuyen">${trip.tuyenGiao}</td>
                <td class="col-phi">${dinhDangSoNguyenVN(ketQua.phiApDung)}</td>
                <td class="col-ghichu">${ghiChuStr}</td>
                <td class="col-chungtu">${soChungTuStr}</td>
            </tr>
        `;
    }).join("");

    const tenCuaSo = "HAMACO_PDF_PHI_TINH";
    if (!cuaSoInPhiTinh || cuaSoInPhiTinh.closed) {
        cuaSoInPhiTinh = window.open("", tenCuaSo, "width=920,height=1120");
    }
    if (!cuaSoInPhiTinh) {
        alert("Trình duyệt đang chặn cửa sổ bật lên (Pop-up). Vui lòng cho phép Pop-up để in PDF!");
        return;
    }

    cuaSoInPhiTinh.document.open();
    cuaSoInPhiTinh.document.write(`
        <!DOCTYPE html>
        <html lang="vi">
        <head>
            <meta charset="UTF-8">
            <title>Bảng Kê Chi Phí Giao Hàng Theo Xe - Tháng ${thang2So}/${namNum}</title>
            <style>
                @page {
                    size: A4 portrait;
                    margin: 14mm 12mm 14mm 12mm;
                }
                *, *::before, *::after {
                    box-sizing: border-box;
                }
                body {
                    font-family: "Times New Roman", Times, serif;
                    color: #000;
                    margin: 0;
                    padding: 0;
                    font-size: 12px;
                }
                .company {
                    font-weight: 700;
                    font-size: 11.5px;
                    line-height: 1.35;
                    text-transform: uppercase;
                    text-align: left;
                }
                .title {
                    text-align: center;
                    font-weight: 700;
                    font-size: 16px;
                    text-transform: uppercase;
                    margin-top: 10px;
                    letter-spacing: 0.2px;
                }
                .subtitle {
                    text-align: center;
                    font-weight: 700;
                    font-size: 12px;
                    margin-top: 3px;
                    margin-bottom: 12px;
                }
                .meta-row {
                    display: flex;
                    gap: 42px;
                    font-size: 12px;
                    margin-bottom: 6px;
                }
                .meta-row strong {
                    font-weight: 700;
                }
                table {
                    width: 100%;
                    border-collapse: collapse;
                    table-layout: fixed;
                }
                th, td {
                    border: 1px solid #000;
                    padding: 4px 5px;
                    font-size: 11.5px;
                    line-height: 1.25;
                    word-wrap: break-word;
                }
                thead th {
                    background-color: #a6a6a6 !important;
                    -webkit-print-color-adjust: exact;
                    print-color-adjust: exact;
                    font-weight: 700;
                    text-align: center !important;
                    vertical-align: middle;
                }
                .col-stt { width: 5%; text-align: center; }
                .col-ngay { width: 11%; text-align: center; }
                .col-xe { width: 11%; text-align: center; }
                .col-tuyen { width: 20%; text-align: left; }
                .col-phi { width: 10%; text-align: right; }
                .col-ghichu { width: 16%; text-align: left; }
                .col-chungtu { width: 27%; text-align: left; }
                th.col-stt,
                th.col-ngay,
                th.col-xe,
                th.col-tuyen,
                th.col-phi,
                th.col-ghichu,
                th.col-chungtu {
                    text-align: center !important;
                }
                .tong-cong-row td {
                    font-weight: 700;
                    background-color: #ffffff;
                }
                .tong-cong-label {
                    text-align: center;
                }
                .tong-cong-val {
                    text-align: right;
                }
                .footer-sign {
                    margin-top: 14px;
                    width: 100%;
                    page-break-inside: avoid;
                    break-inside: avoid;
                }
                .sign-date {
                    text-align: right;
                    font-size: 11.5px;
                    padding-right: 16px;
                    margin-bottom: 6px;
                }
                .sign-cols {
                    display: flex;
                    justify-content: space-between;
                    text-align: center;
                    font-weight: 700;
                    font-size: 12px;
                }
                .sign-cols > div {
                    width: 33.33%;
                }
                @media print {
                    .no-print { display: none !important; }
                }
            </style>
        </head>
        <body>
            <div class="no-print" style="background:#f1f5f9; padding:8px 12px; margin-bottom:10px; border-bottom:1px solid #cbd5e1; display:flex; justify-content:space-between; align-items:center; font-family:Arial,sans-serif;">
                <span style="font-size:12px; color:#334155;">Xem trước <b>Bảng kê chi phí giao hàng theo xe</b> — Tháng ${thang2So}/${namNum}</span>
                <button type="button" id="btnPrintNow" style="background:#0284c7; color:#fff; border:none; padding:6px 14px; border-radius:4px; font-weight:700; cursor:pointer;">🖨️ In / Lưu PDF</button>
            </div>

            <div class="company">
                CÔNG TY CỔ PHẦN VẬT TƯ HẬU GIANG<br>
                PHÒNG KINH DOANH SƠN
            </div>

            <div class="title">BẢNG KÊ CHI PHÍ GIAO HÀNG THEO XE</div>
            <div class="subtitle">Tháng ${thangNum} Năm ${namNum}</div>

            <div class="meta-row">
                <div><strong>Nhân viên:</strong> ${tenNhanVienHienThi}</div>
                <div><strong>Chức danh:</strong> ${chucDanhHienThi}</div>
            </div>

            <table>
                <thead>
                    <tr>
                        <th class="col-stt">STT</th>
                        <th class="col-ngay">Ngày giao</th>
                        <th class="col-xe">Số xe</th>
                        <th class="col-tuyen">Tuyến giao/Điểm đến</th>
                        <th class="col-phi">Chi phí<br>theo xe<br>(VNĐ)</th>
                        <th class="col-ghichu">Ghi chú</th>
                        <th class="col-chungtu">Số chứng từ</th>
                    </tr>
                </thead>
                <tbody>
                    ${rowsHtml}
                    <tr class="tong-cong-row">
                        <td colspan="4" class="tong-cong-label">TỔNG CỘNG</td>
                        <td class="tong-cong-val">${dinhDangSoNguyenVN(tongChiPhi)}</td>
                        <td></td>
                        <td></td>
                    </tr>
                </tbody>
            </table>

            <div class="footer-sign">
                <div class="sign-date">Cần Thơ, ngày 30 tháng 11 năm 2026</div>
                <div class="sign-cols">
                    <div>Trưởng đơn vị</div>
                    <div>Người kiểm tra</div>
                    <div>Người lập bảng</div>
                </div>
            </div>

            <script>
                document.getElementById("btnPrintNow")?.addEventListener("click", function() {
                    window.print();
                });
            </script>
        </body>
        </html>
    `);
    cuaSoInPhiTinh.document.close();
    cuaSoInPhiTinh.focus();
}

function renderChiTietPhiTinh(items = [], vaiTro = "tai-xe") {
    const dsEl = document.getElementById("danhSachXemPhiTinh");
    if (!dsEl) return;

    if (!items.length) {
        dsEl.innerHTML = `<div style="text-align:center; color:#64748b; font-size:12px; padding:16px; background:#fff; border:1px dashed #cbd5e1; border-radius:8px;">Không có chuyến phù hợp với bộ lọc hiện tại.</div>`;
        return;
    }

    dsEl.innerHTML = items.map(({ trip, ketQua }, idx) => {
        const trangThaiTinh = ketQua.coDiTinh
            ? `<span style="background:#dcfce7; color:#166534; padding:1px 6px; border-radius:999px; font-size:10px; font-weight:700;">Đi tỉnh (&gt; ${ketQua.nguongNoiO}km)</span>`
            : `<span style="background:#f1f5f9; color:#475569; padding:1px 6px; border-radius:999px; font-size:10px; font-weight:600;">≤ ${ketQua.nguongNoiO}km (0 đ)</span>`;

        const chiTietVaiTro = vaiTro === "tai-xe"
            ? `TX: <strong>${trip.taiXe || "---"}</strong> • Phí TX: <strong>${dinhDangTienVnd(ketQua.phiTaiXe)}</strong>`
            : (vaiTro === "giao-nhan"
                ? `GN: <strong>${trip.giaoNhan || "---"}</strong> • Phí GN: <strong>${dinhDangTienVnd(ketQua.phiGiaoNhan)}</strong>`
                : `TX: <strong>${trip.taiXe || "---"}</strong> (${dinhDangTienVnd(ketQua.phiTaiXe)}) • GN: <strong>${trip.giaoNhan || "---"}</strong> (${dinhDangTienVnd(ketQua.phiGiaoNhan)})`);

        return `
            <div class="the-phi-tinh-item">
                <div class="the-phi-tinh-hang-tren">
                    <div>
                        #${idx + 1} • ${dinhDangNgayDdMmYyyy(trip.ngay)} • <span style="color:#0284c7;">${trip.phuongTien}</span> (Chuyến ${trip.soChuyen}) ${trangThaiTinh}
                    </div>
                    <div style="font-size:12.5px; font-weight:700; color:#7c3aed;">
                        ${dinhDangTienVnd(ketQua.phiApDung)}
                    </div>
                </div>

                <div style="font-size:11.5px; color:#1e293b;">
                    📍 <strong>Tuyến/Điểm đến:</strong> ${trip.tuyenGiao}
                </div>

                <div class="the-phi-tinh-chi-tiet" style="background:#f8fafc; padding:4px 7px; border-radius:5px;">
                    <span>🛣️ Km đi về: <strong>${ketQua.kmDiVe.toLocaleString("vi-VN")} km</strong> (Đi ${trip.kmDi} + Về ${trip.kmVe}) • ⚖️ Tải: <strong>${ketQua.khoiLuongKg.toLocaleString("vi-VN")} kg</strong></span>
                    <span>${chiTietVaiTro}</span>
                </div>
            </div>
        `;
    }).join("");
}

export async function xemLaiDanhSachPhiTinh(batBuocTaiLai = false, capNhatListNv = true) {
    const dsEl = document.getElementById("danhSachXemPhiTinh");
    const tongEl = document.getElementById("tongTienXemPhiTinh");
    const txEl = document.getElementById("tongPhiTinhTaiXe");
    const gnEl = document.getElementById("tongPhiTinhGiaoNhan");
    if (!dsEl) return;

    const thangVal = (document.getElementById("thangXemPhiTinh")?.value || "").trim();
    const vaiTro = layVaiTroChon();

    if (!thangVal || !/^\d{4}-\d{2}$/.test(thangVal)) {
        dsEl.innerHTML = `<div style="text-align:center; color:#64748b; font-size:12px; padding:14px;">Vui lòng chọn tháng năm rồi bấm Tải.</div>`;
        return;
    }

    const [namStr, thangStr] = thangVal.split("-");
    const namNum = parseInt(namStr, 10);
    const thangNum = parseInt(thangStr, 10);
    const keyThang = `${namNum}-${String(thangNum).padStart(2, "0")}`;
    const coCacheSan = !batBuocTaiLai && (
        Boolean(layDuLieuTuCacheVanChuyen(thangNum, namNum)) || cacheChuyenTheoThang.has(keyThang)
    );

    if (!coCacheSan) {
        dsEl.innerHTML = `<div style="text-align:center; color:#64748b; font-size:12px; padding:14px;"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải và tính phí tỉnh...</div>`;
    }

    try {
        await taiNguongNoiOPhuongTien(batBuocTaiLai);
        const allTrips = await layChuyenTongHopTheoThang(thangNum, namNum, batBuocTaiLai);

        const nvEl = layElementBoLocNhanVien();
        if (capNhatListNv || (nvEl && nvEl.tagName === "SELECT" && nvEl.options.length <= 1)) {
            capNhatTuyChonNhanVien(allTrips, vaiTro);
        }

        const nvLocSauCapNhat = (layElementBoLocNhanVien()?.value || "").trim();
        const danhSachLoc = locDanhSachChuyenTheoVaiTroVaNhanVien(allTrips, vaiTro, nvLocSauCapNhat);

        danhSachChuyenDaTinhHienTai = danhSachLoc.map((trip) => ({
            trip,
            ketQua: tinhPhiTinhChuyen(trip, nvLocSauCapNhat, vaiTro)
        }));

        const tongTx = danhSachChuyenDaTinhHienTai.reduce((s, x) => s + x.ketQua.phiTaiXe, 0);
        const tongGn = danhSachChuyenDaTinhHienTai.reduce((s, x) => s + x.ketQua.phiGiaoNhan, 0);
        const tongHienThi = danhSachChuyenDaTinhHienTai.reduce((s, x) => s + x.ketQua.phiApDung, 0);

        if (tongEl) tongEl.textContent = dinhDangTienVnd(tongHienThi);
        if (txEl) txEl.textContent = dinhDangTienVnd(tongTx);
        if (gnEl) gnEl.textContent = dinhDangTienVnd(tongGn);

        renderChiTietPhiTinh(danhSachChuyenDaTinhHienTai, vaiTro);
    } catch (err) {
        console.error("Lỗi tính phí tỉnh:", err);
        dsEl.innerHTML = `<div style="text-align:center; color:#ef4444; font-size:12px; padding:14px;">Lỗi tải dữ liệu phí tỉnh!</div>`;
    }
}

function ganSuKienGiaoDienPhiTinh() {
    if (window._daGanSuKienPhiTinh) return;
    window._daGanSuKienPhiTinh = true;

    const thangVc = document.getElementById("thangVanChuyen");
    const thangPt = document.getElementById("thangXemPhiTinh");
    const vaiTroEl = document.getElementById("filterVaiTroPhiTinh");
    const nvEl = layElementBoLocNhanVien();
    const btnTai = document.getElementById("btnTaiPhiTinh");
    const btnIn = document.getElementById("btnInPdfPhiTinh");
    const dsEl = document.getElementById("danhSachXemPhiTinh");

    if (thangPt && !thangPt.value) {
        if (thangVc && thangVc.value) {
            thangPt.value = thangVc.value;
        } else {
            const now = new Date();
            thangPt.value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
        }
    }

    if (vaiTroEl) {
        vaiTroEl.addEventListener("change", () => {
            xemLaiDanhSachPhiTinh(false, true);
        });
    }

    if (nvEl) {
        const eventName = nvEl.tagName === "SELECT" ? "change" : "input";
        nvEl.addEventListener(eventName, () => {
            xemLaiDanhSachPhiTinh(false, false);
        });
    }

    if (btnTai) {
        btnTai.addEventListener("click", () => {
            xemLaiDanhSachPhiTinh(true, true);
        });
    }

    if (btnIn) {
        btnIn.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            inPdfBangKePhiTinh();
        });
    }

    if (dsEl) {
        dsEl.innerHTML = `<div style="text-align:center; color:#64748b; font-size:12px; padding:14px;">Bấm <b>Tải</b> để xem dữ liệu phí tỉnh.</div>`;
    }
}

window.taiNguongNoiOPhuongTien = taiNguongNoiOPhuongTien;
window.layNguongNoiOCuaXe = layNguongNoiOCuaXe;
window.tongHopChuyenVaKmDiVe = tongHopChuyenVaKmDiVe;
window.tinhPhiTinhTaiXe = tinhPhiTinhTaiXe;
window.tinhPhiTinhGiaoNhan = tinhPhiTinhGiaoNhan;
window.tinhPhiTinhChuyen = tinhPhiTinhChuyen;
window.xemLaiDanhSachPhiTinh = () => xemLaiDanhSachPhiTinh(true, true);
window.inPdfBangKePhiTinh = inPdfBangKePhiTinh;

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", ganSuKienGiaoDienPhiTinh, { once: true });
} else {
    ganSuKienGiaoDienPhiTinh();
}
