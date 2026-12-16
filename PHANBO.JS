import { collection, getDocs } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const CACHE_TTL_MS = 10 * 60 * 1000;
let _refCache = null;
let _refCacheTime = 0;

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

function vietHoaChuCaiDau(str) {
    if (!str || typeof str !== "string") return "";
    return str
        .trim()
        .replace(/\s+/g, " ")
        .toLocaleLowerCase("vi-VN")
        .replace(
            /(^|\s|[-/,(])([a-zàáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ])/giu,
            (m, p, c) => p + c.toLocaleUpperCase("vi-VN")
        );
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

function tinhKmGiaoDon(sortedDons, index) {
    const don = sortedDons[index];
    const kmKT = laySoHopLe(don?.kmKetThucGiaoHang);
    if (Number.isNaN(kmKT)) return 0;
    if (index === 0) {
        const kmBD = laySoHopLe(don?.kmBatDauGiaoHang);
        return Number.isNaN(kmBD) ? 0 : kmKT - kmBD;
    }
    const kmKTTruoc = laySoHopLe(sortedDons[index - 1]?.kmKetThucGiaoHang);
    return Number.isNaN(kmKTTruoc) ? 0 : kmKT - kmKTTruoc;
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
    const xeClean = String(bienSo || "").trim().toUpperCase();
    const list = (ptList || [])
        .filter((p) => String(p.bienSo || p.id || "").trim().toUpperCase() === xeClean)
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
        if (nextTrip.bienSo !== trip.bienSo) continue;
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

function laKhoTbvs(khoXuat) {
    const kho = khoXuat !== undefined && khoXuat !== null ? String(khoXuat).trim() : "";
    return kho === "61" || kho === "69";
}

function layCauHinhPhuongTien(ptList, bienSo, dateObj) {
    const xeClean = String(bienSo || "").trim().toUpperCase();
    const list = (ptList || []).filter(
        (p) => String(p.bienSo || p.id || "").trim().toUpperCase() === xeClean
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

function layDinhMucNhienLieu(ptList, bienSo, dateObj) {
    const chosen = layCauHinhPhuongTien(ptList, bienSo, dateObj);
    if (!chosen) return 0.16;
    const dinhMuc = Number(chosen.dinhMuc);
    return Number.isNaN(dinhMuc) ? 0.16 : dinhMuc;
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

function layDonGiaDauGanNhatTruocDo(nhienLieuList, bienSo, dateObj) {
    const xeClean = String(bienSo || "").trim().toUpperCase();
    const list = (nhienLieuList || [])
        .filter((nl) => String(nl.bienSo || "").trim().toUpperCase() === xeClean)
        .sort((a, b) => {
            const ta = a._dateDo?.getTime() || 0;
            const tb = b._dateDo?.getTime() || 0;
            if (ta !== tb) return ta - tb;
            return String(a.ngayTaoHeThong || a.id || "").localeCompare(String(b.ngayTaoHeThong || b.id || ""));
        });
    if (list.length === 0) return 0;
    let prior = null;
    if (dateObj && !Number.isNaN(dateObj.getTime())) {
        const endDayMs = new Date(
            dateObj.getFullYear(),
            dateObj.getMonth(),
            dateObj.getDate(),
            23,
            59,
            59,
            999
        ).getTime();
        for (const nl of list) {
            const t = nl._dateDo?.getTime() || 0;
            if (t <= endDayMs) {
                prior = nl;
            }
        }
    }
    const picked = prior || list[list.length - 1];
    return Number(picked.donGia) || 0;
}

function khopChuyenPhi(record, bienSo, ngayChuan, soChuyen) {
    if (String(record.bienSo || "").trim().toUpperCase() !== String(bienSo || "").trim().toUpperCase()) {
        return false;
    }
    const recNgay = dinhDangNgayDdMmYyyy(record.ngay || record.ngayThangNam || "");
    if (recNgay !== ngayChuan) return false;
    const rawChuyen =
        record.chuyenVtracking ?? record.chuyenId ?? record.chuyenKey ?? record.chuyen ?? record.tenChuyen ?? "";
    const matchNum = String(rawChuyen).match(/\d+/);
    const recNum = matchNum ? parseInt(matchNum[0], 10) : NaN;
    const tripNum = parseInt(soChuyen, 10);
    if (!Number.isNaN(recNum) && !Number.isNaN(tripNum)) {
        return recNum === tripNum;
    }
    return String(rawChuyen).trim() === String(soChuyen).trim();
}

function tinhPhiTinhChuyen(trip, kmChuyen, nguongNoiO, dsTaiXe, dsGiaoNhan) {
    const dons = trip.dons || [];
    const khoiLuongKg = dons.reduce((sum, d) => {
        const tai = Number(d.tTai);
        if (!Number.isNaN(tai) && d.tTai !== undefined && d.tTai !== null && String(d.tTai).trim() !== "") {
            return sum + tai;
        }
        return sum + (Number(d.sonTbvsKg) || 0) + (Number(d.botTretKg) || 0);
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

function layChungTuDon(don) {
    const pxk = don?.pxk !== undefined && don?.pxk !== null ? String(don.pxk).trim() : "";
    if (pxk && pxk !== "--") return pxk;
    return chuanHoaMaPhieuChungTu(don?.maPhieu || don?.id || "");
}

export async function taiDuLieuPhuTroPhanBo(batBuocTaiLai = false) {
    if (!batBuocTaiLai && _refCache && Date.now() - _refCacheTime < CACHE_TTL_MS) {
        return _refCache;
    }
    const db = window.db;
    if (!db) throw new Error("Chưa khởi tạo window.db");
    const [ptSnap, clSnap, nlSnap, epSnap, bcpSnap] = await Promise.all([
        getDocs(collection(db, "PHUONGTIEN")),
        getDocs(collection(db, "COCAU-LUONG")),
        getDocs(collection(db, "NHIENLIEU")),
        getDocs(collection(db, "EPASS")),
        getDocs(collection(db, "BENCAUPHA"))
    ]);
    const ptList = ptSnap.docs.map((d) => {
        const data = d.data() || {};
        return {
            id: d.id,
            ...data,
            _dateApDung: parseDateObj(data.ngayApDung) || new Date(2000, 0, 1)
        };
    });
    const cocauList = clSnap.docs.map((d) => {
        const data = d.data() || {};
        const docPrefix = d.id.split("_")[0] || d.id;
        return {
            id: d.id,
            ...data,
            _tenKey: data.tenNhanVien || data.taiXe || data.hoTen || data.tenTaiXe || docPrefix,
            _dateApDung: parseDateObj(data.ngayApDung || data.tuNgay) || new Date(2000, 0, 1)
        };
    });
    const nhienLieuList = nlSnap.docs.map((d) => {
        const data = d.data() || {};
        const dateDo =
            parseDateObj(data.ngayDo) ||
            (data.nam && data.thang
                ? new Date(Number(data.nam), Number(data.thang) - 1, 1)
                : new Date(2000, 0, 1));
        return {
            id: d.id,
            ...data,
            _dateDo: dateDo
        };
    });
    const epassList = epSnap.docs.map((d) => ({ id: d.id, ...(d.data() || {}) }));
    const benCauPhaList = bcpSnap.docs.map((d) => ({ id: d.id, ...(d.data() || {}) }));
    _refCache = { ptList, cocauList, nhienLieuList, epassList, benCauPhaList };
    _refCacheTime = Date.now();
    return _refCache;
}

function layTapBienSoPhuongTienHopLe(ptList) {
    const setXe = new Set();
    (ptList || []).forEach((p) => {
        const bs = String(p?.bienSo || p?.id || "").trim().toUpperCase();
        if (bs) setXe.add(bs);
    });
    return setXe;
}

function tinhDuLieuChiTietPhanBo(
    dsDonVanChuyen = [],
    refData = {},
    bienSoLoc = "",
    tuKhoaLoc = "",
    cheDoXuat = "tat-ca",
    chiLayPhuongTienCoTrongDanhMuc = false
) {
    const keySearch = loaiBoDau(tuKhoaLoc);
    const tapBienSoPhuongTien = chiLayPhuongTienCoTrongDanhMuc
        ? layTapBienSoPhuongTienHopLe(refData.ptList)
        : null;
    let donsHopLe = (dsDonVanChuyen || []).filter((d) => {
        if (!laDonDaGiao(d)) return false;
        if (tapBienSoPhuongTien) {
            const bsDon = String(d.phuongTien || "").trim().toUpperCase();
            if (!bsDon || !tapBienSoPhuongTien.has(bsDon)) return false;
        }
        return true;
    });
    if (bienSoLoc) {
        const xeFilter = bienSoLoc.toLowerCase();
        donsHopLe = donsHopLe.filter((d) => String(d.phuongTien || "").toLowerCase().includes(xeFilter));
    }
    if (keySearch) {
        donsHopLe = donsHopLe.filter((d) => {
            const hay = `${d.phuongTien || ""} ${d.taiXe || ""} ${d.giaoNhan || ""} ${d.doiTuong || ""} ${d.khoXuat || ""} ${d.maPhieu || ""} ${d.vungTieuThu || ""}`;
            return loaiBoDau(hay).includes(keySearch);
        });
    }
    const tripMap = {};
    donsHopLe.forEach((don) => {
        const xe = String(don.phuongTien || "").trim();
        if (!xe || xe.toLowerCase().includes("xe máy")) return;
        const ngayStr = layNgayChuyen(don);
        const soChuyenRaw =
            don.chuyenVtracking !== undefined && don.chuyenVtracking !== null && String(don.chuyenVtracking).trim() !== ""
                ? don.chuyenVtracking
                : (don.chuyen || 1);
        const soChuyen = Number(soChuyenRaw) || 1;
        const key = `${xe}___${ngayStr}___${soChuyen}`;
        if (!tripMap[key]) {
            tripMap[key] = {
                key,
                bienSo: xe,
                ngayStr,
                dateObj: parseDateObj(ngayStr),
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
        if (a.bienSo !== b.bienSo) return a.bienSo.localeCompare(b.bienSo);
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
    const dsChuyen =
        cheDoXuat === "tbvs"
            ? dsChuyenDayDu.filter((trip) => (trip.dons || []).some((d) => laKhoTbvs(d.khoXuat)))
            : dsChuyenDayDu;
    const tongThang = {
        soChuyen: dsChuyen.length,
        tTaiSon: 0,
        tTaiTbvs: 0,
        tongPhi: 0,
        son: { luongSanLuong: 0, tongPhi: 0 },
        tbvs: { phiDau: 0, luongKm: 0, phiTinh: 0, epassPhaBen: 0, luongSanLuong: 0, tongPhi: 0 }
    };
    const bangKeChiTiet = [];
    const numericStopFields = [
        "km",
        "tieuThuLit",
        "thanhTienDau",
        "luongKm",
        "phiTinh",
        "epassPhaBen",
        "luongSanLuong",
        "luongSanLuongSon",
        "luongSanLuongTbvs",
        "tongPhi",
        "trongTaiSon",
        "trongTaiTbvs"
    ];
    const rows = dsChuyen.map((trip) => {
        const sortedDons = trip._sortedDons || sapXepDonTheoKmKetThuc(trip.dons);
        let taiSon = 0;
        let taiTbvs = 0;
        const khoXuatSet = new Set();
        sortedDons.forEach((d) => {
            const tai = Number(d.tTai) || 0;
            const nganh = layNganhTheoKhoXuat(d.khoXuat);
            if (nganh === "Sơn") taiSon += tai;
            else if (nganh === "TBVS") taiTbvs += tai;
            const khoStr = d.khoXuat !== undefined && d.khoXuat !== null ? String(d.khoXuat).trim() : "";
            if (khoStr && khoStr !== "--") khoXuatSet.add(khoStr);
        });
        const tongTaiChuyen = taiSon + taiTbvs;
        const noiO = layNguongNoiO(refData.ptList, trip.bienSo, trip.dateObj);
        const dinhMucChuyen = layDinhMucNhienLieu(refData.ptList, trip.bienSo, trip.dateObj);
        const dsTaiXe = Array.from(trip.taiXeSet);
        const dsGiaoNhan = Array.from(trip.giaoNhanSet);
        const taiXeLabel = dsTaiXe.length > 0 ? dsTaiXe.join(", ") : "Chưa gán TX";
        const cocauTx = timCoCauLuong(refData.cocauList, dsTaiXe[0] || "", trip.dateObj, "Tài xế");
        const groupedStops = [];
        const stopIndexMap = {};
        const totalTaiDon = sortedDons.reduce((s, d) => s + (Number(d.tTai) || 0), 0);
        const donCount = sortedDons.length || 1;
        sortedDons.forEach((don, index) => {
            const kmDon = tinhKmGiaoDon(sortedDons, index);
            const taiDon = Number(don.tTai) || 0;
            const nganhDon = layNganhTheoKhoXuat(don.khoXuat);
            const tenTxDon = don.taiXe && String(don.taiXe).trim() !== ""
                ? String(don.taiXe).trim()
                : (dsTaiXe[0] || "");
            const cocauDon = tenTxDon
                ? timCoCauLuong(refData.cocauList, tenTxDon, trip.dateObj, "Tài xế")
                : null;
            const luongSanLuongDon = tinhLuongSanLuongDon(don, cocauDon);
            const dt = don.doiTuong ? vietHoaChuCaiDau(don.doiTuong) : "";
            const kho = don.khoXuat !== undefined && don.khoXuat !== null ? String(don.khoXuat).trim() : "";
            const ct = layChungTuDon(don);
            const groupKey = `${dt}___${kho}`;
            const stopValues = {
                noiGiao: dt,
                kho,
                km: kmDon,
                tieuThuLit: 0,
                donGiaDau: 0,
                thanhTienDau: 0,
                luongKm: 0,
                phiTinh: 0,
                epassPhaBen: 0,
                luongSanLuong: luongSanLuongDon,
                luongSanLuongSon: nganhDon === "Sơn" ? luongSanLuongDon : 0,
                luongSanLuongTbvs: nganhDon === "TBVS" ? luongSanLuongDon : 0,
                tongPhi: 0,
                trongTaiSon: nganhDon === "Sơn" ? taiDon : 0,
                trongTaiTbvs: nganhDon === "TBVS" ? taiDon : 0,
                chungTuList: ct ? [ct] : []
            };
            if (stopIndexMap[groupKey] === undefined) {
                stopIndexMap[groupKey] = groupedStops.length;
                groupedStops.push(stopValues);
            } else {
                const g = groupedStops[stopIndexMap[groupKey]];
                numericStopFields.forEach((f) => {
                    g[f] += stopValues[f];
                });
                if (ct && !g.chungTuList.includes(ct)) {
                    g.chungTuList.push(ct);
                }
            }
        });
        const kmVe = trip._kmVe;
        const kmChuyen = trip._kmChuyen;
        const isNoiO = kmChuyen <= noiO;
        const tieuHaoLit = Number((kmChuyen * dinhMucChuyen).toFixed(2));
        const tongTrongTaiStops = groupedStops.reduce(
            (sum, s) => sum + (Number(s.trongTaiSon) || 0) + (Number(s.trongTaiTbvs) || 0),
            0
        );
        const soStop = groupedStops.length;
        let congDonLit = 0;
        groupedStops.forEach((stop, idx) => {
            const taiStop = (Number(stop.trongTaiSon) || 0) + (Number(stop.trongTaiTbvs) || 0);
            const tyTrongTai =
                tongTrongTaiStops > 0
                    ? taiStop / tongTrongTaiStops
                    : soStop > 0
                      ? 1 / soStop
                      : 0;
            let litStop = 0;
            if (idx === soStop - 1 && soStop > 0 && tieuHaoLit !== 0) {
                litStop = Number((tieuHaoLit - congDonLit).toFixed(2));
            } else {
                litStop = Number((tieuHaoLit * tyTrongTai).toFixed(2));
                congDonLit += litStop;
            }
            stop.tieuThuLit = litStop;
        });
        const donGiaKm = cocauTx
            ? isNoiO
                ? Number(cocauTx.donGiaNoiO ?? cocauTx.donGiaKmNoiO ?? cocauTx.luongKmNoiO) || 0
                : Number(cocauTx.donGiaNgoaiO ?? cocauTx.donGiaKmNgoaiO ?? cocauTx.luongKmNgoaiO) || 0
            : 0;
        const luongKmChuyen = Math.round(kmChuyen * donGiaKm);
        const donGiaDau = layDonGiaDauGanNhatTruocDo(refData.nhienLieuList, trip.bienSo, trip.dateObj);
        const phiDauChuyen = Math.round(tieuHaoLit * donGiaDau);
        const phiEpassChuyen = Math.round(
            (refData.epassList || [])
                .filter((ep) => khopChuyenPhi(ep, trip.bienSo, trip.ngayStr, trip.soChuyen))
                .reduce((sum, ep) => sum + (Number(ep.soTien) || 0), 0)
        );
        const phiBenCauPhaChuyen = Math.round(
            (refData.benCauPhaList || [])
                .filter((bcp) => khopChuyenPhi(bcp, trip.bienSo, trip.ngayStr, trip.soChuyen))
                .reduce((sum, bcp) => sum + (Number(bcp.soTien) || 0), 0)
        );
        const epassPhaBenChuyen = phiEpassChuyen + phiBenCauPhaChuyen;
        const phiTinhChuyen = tinhPhiTinhChuyen(trip, kmChuyen, noiO, dsTaiXe, dsGiaoNhan);
        // Lương sản lượng của đơn vị nào đơn vị đó tự chịu, không chia theo tỷ trọng tải chuyến
        const luongSanLuongSonChuyen = Math.round(
            groupedStops.reduce((sum, stop) => sum + (Number(stop.luongSanLuongSon) || 0), 0)
        );
        const luongSanLuongTbvsChuyen = Math.round(
            groupedStops.reduce((sum, stop) => sum + (Number(stop.luongSanLuongTbvs) || 0), 0)
        );
        const luongSanLuongChuyen = Math.round(
            groupedStops.reduce((sum, stop) => sum + (Number(stop.luongSanLuong) || 0), 0)
        );
        const phiChungChuyen = luongKmChuyen + phiDauChuyen + epassPhaBenChuyen + phiTinhChuyen;
        const tongPhiChuyen = phiChungChuyen + luongSanLuongChuyen;
        const tyLeTbvsFrac = tongTaiChuyen > 0 ? taiTbvs / tongTaiChuyen : 0;
        const tyLeSonFrac = tongTaiChuyen > 0 ? taiSon / tongTaiChuyen : 0;
        // Các chi phí chung của chuyến chia theo tỷ trọng tải TBVS
        const tbvsPhiDau = Math.round(phiDauChuyen * tyLeTbvsFrac);
        const tbvsLuongKm = Math.round(luongKmChuyen * tyLeTbvsFrac);
        const tbvsPhiTinh = Math.round(phiTinhChuyen * tyLeTbvsFrac);
        const tbvsEpassPhaBen = Math.round(epassPhaBenChuyen * tyLeTbvsFrac);
        // Phân bổ TBVS = phần chi phí chung chia theo tỷ trọng + lương sản lượng thực tế của TBVS
        const phiChungTbvsChuyen = Math.round(phiChungChuyen * tyLeTbvsFrac);
        const phanBoTbvsChuyen = phiChungTbvsChuyen + luongSanLuongTbvsChuyen;
        const phiSon = Math.max(0, tongPhiChuyen - phanBoTbvsChuyen);
        tongThang.tTaiSon += taiSon;
        tongThang.tTaiTbvs += taiTbvs;
        tongThang.tongPhi += tongPhiChuyen;
        tongThang.son.luongSanLuong += luongSanLuongSonChuyen;
        tongThang.son.tongPhi += phiSon;
        tongThang.tbvs.phiDau += tbvsPhiDau;
        tongThang.tbvs.luongKm += tbvsLuongKm;
        tongThang.tbvs.phiTinh += tbvsPhiTinh;
        tongThang.tbvs.epassPhaBen += tbvsEpassPhaBen;
        tongThang.tbvs.luongSanLuong += luongSanLuongTbvsChuyen;
        tongThang.tbvs.tongPhi += phanBoTbvsChuyen;
        bangKeChiTiet.push({
            isTongChuyen: true,
            bienSo: trip.bienSo,
            ngayStr: trip.ngayStr,
            soChuyen: trip.soChuyen,
            noiGiao: `${trip.ngayStr} - ${trip.bienSo} - CHUYẾN ${trip.soChuyen}`,
            kho: Array.from(khoXuatSet).join(", "),
            km: kmChuyen,
            tieuThuLit: tieuHaoLit,
            donGiaDau,
            thanhTienDau: phiDauChuyen,
            luongKm: luongKmChuyen,
            phiTinh: phiTinhChuyen,
            epassPhaBen: epassPhaBenChuyen,
            luongSanLuong: luongSanLuongChuyen,
            luongSanLuongSon: luongSanLuongSonChuyen,
            luongSanLuongTbvs: luongSanLuongTbvsChuyen,
            tongPhi: tongPhiChuyen,
            trongTai: tongTaiChuyen,
            trongTaiSon: taiSon,
            trongTaiTbvs: taiTbvs,
            pctTbvs: tyLeTbvsFrac * 100,
            phanBoTbvs: phanBoTbvsChuyen,
            chungTu: ""
        });
        groupedStops.forEach((stop) => {
            const tongTaiStop = stop.trongTaiSon + stop.trongTaiTbvs;
            const pctSoVoiChuyen = tongTaiChuyen > 0 ? (tongTaiStop / tongTaiChuyen) * 100 : 0;
            const pctTbvsStop = tongTaiStop > 0 ? (stop.trongTaiTbvs / tongTaiStop) * 100 : tyLeTbvsFrac * 100;
            const ratioDon = totalTaiDon > 0 ? tongTaiStop / totalTaiDon : 1 / donCount;
            const thanhTienStop = phiDauChuyen * ratioDon;
            const luongKmStop = luongKmChuyen * ratioDon;
            const phiTinhStop = phiTinhChuyen * ratioDon;
            const epassStop = epassPhaBenChuyen * ratioDon;
            const luongSanLuongStop = Math.round(Number(stop.luongSanLuong) || 0);
            const luongSanLuongTbvsStop = Math.round(Number(stop.luongSanLuongTbvs) || 0);
            const phiChungStop = thanhTienStop + luongKmStop + phiTinhStop + epassStop;
            const tongPhiStop = phiChungStop + luongSanLuongStop;
            const phanBoTbvsStop =
                Math.round(phiChungStop * (pctTbvsStop / 100)) + luongSanLuongTbvsStop;
            bangKeChiTiet.push({
                isTongChuyen: false,
                bienSo: trip.bienSo,
                ngayStr: trip.ngayStr,
                soChuyen: trip.soChuyen,
                noiGiao: stop.noiGiao,
                kho: stop.kho,
                km: stop.km,
                tieuThuLit: stop.tieuThuLit,
                donGiaDau,
                thanhTienDau: thanhTienStop,
                luongKm: luongKmStop,
                phiTinh: phiTinhStop,
                epassPhaBen: epassStop,
                luongSanLuong: luongSanLuongStop,
                luongSanLuongSon: Math.round(Number(stop.luongSanLuongSon) || 0),
                luongSanLuongTbvs: luongSanLuongTbvsStop,
                tongPhi: tongPhiStop,
                trongTai: tongTaiStop,
                trongTaiSon: stop.trongTaiSon,
                trongTaiTbvs: stop.trongTaiTbvs,
                pctTbvs: pctSoVoiChuyen,
                phanBoTbvs: phanBoTbvsStop,
                chungTu: stop.chungTuList.join(", ")
            });
        });
        bangKeChiTiet.push({
            isTongChuyen: false,
            bienSo: trip.bienSo,
            ngayStr: trip.ngayStr,
            soChuyen: trip.soChuyen,
            noiGiao: "Về kho",
            kho: "",
            km: kmVe,
            tieuThuLit: 0,
            donGiaDau,
            thanhTienDau: 0,
            luongKm: 0,
            phiTinh: 0,
            epassPhaBen: 0,
            luongSanLuong: 0,
            luongSanLuongSon: 0,
            luongSanLuongTbvs: 0,
            tongPhi: 0,
            trongTai: 0,
            trongTaiSon: 0,
            trongTaiTbvs: 0,
            pctTbvs: 0,
            phanBoTbvs: 0,
            chungTu: ""
        });
        return {
            ...trip,
            taiXeLabel,
            kmChuyen,
            isNoiO,
            taiSon,
            taiTbvs,
            phiDauChuyen,
            luongKmChuyen,
            phiTinhChuyen,
            epassPhaBenChuyen,
            luongSanLuongChuyen,
            luongSanLuongSonChuyen,
            luongSanLuongTbvsChuyen,
            tongPhiChuyen,
            phiSon,
            phiTbvs: phanBoTbvsChuyen,
            tyLeSonPct: (tyLeSonFrac * 100).toFixed(0),
            tyLeTbvsPct: (tyLeTbvsFrac * 100).toFixed(0)
        };
    });
    return { rows, tongThang, bangKeChiTiet };
}

function tongHopTheoPhuongTien(rows = [], refData = {}) {
    const mapXe = new Map();

    const taoDongTrong = (bienSo) => ({
        bienSo,
        luongSanLuong: 0,
        luongKmVaPhiTinh: 0,
        phiDau: 0,
        epassPhaBen: 0,
        tong: 0,
        kmNoiO: 0,
        kmNgoaiO: 0
    });

    const damBaoXe = (bienSo) => {
        if (!mapXe.has(bienSo)) {
            mapXe.set(bienSo, {
                tongHop: taoDongTrong(bienSo),
                son: taoDongTrong(bienSo),
                tbvs: taoDongTrong(bienSo)
            });
        }
        return mapXe.get(bienSo);
    };

    rows.forEach((r) => {
        const xe = String(r.bienSo || "").trim();
        if (!xe) return;
        const entry = damBaoXe(xe);

        const noiO = layNguongNoiO(refData.ptList, xe, r.dateObj);
        const kmChuyen = Number(r.kmChuyen) || 0;
        const isNoiO = kmChuyen <= noiO;
        const kmNoiOChuyen = isNoiO ? kmChuyen : 0;
        const kmNgoaiOChuyen = isNoiO ? 0 : kmChuyen;

        const phiDauChuyen = Math.round(Number(r.phiDauChuyen) || 0);
        const luongKmChuyen = Math.round(Number(r.luongKmChuyen) || 0);
        const phiTinhChuyen = Math.round(Number(r.phiTinhChuyen) || 0);
        const epassChuyen = Math.round(Number(r.epassPhaBenChuyen) || 0);
        const luongKmPhiTinhChuyen = luongKmChuyen + phiTinhChuyen;

        const luongSlSon = Math.round(Number(r.luongSanLuongSonChuyen) || 0);
        const luongSlTbvs = Math.round(Number(r.luongSanLuongTbvsChuyen) || 0);
        const luongSlTong = Math.round(Number(r.luongSanLuongChuyen) || 0);

        const tongTai = (Number(r.taiSon) || 0) + (Number(r.taiTbvs) || 0);
        const tyLeTbvs = tongTai > 0 ? (Number(r.taiTbvs) || 0) / tongTai : 0;
        const tyLeSon = tongTai > 0 ? (Number(r.taiSon) || 0) / tongTai : 0;

        // 1. TỔNG HỢP
        entry.tongHop.luongSanLuong += luongSlTong;
        entry.tongHop.luongKmVaPhiTinh += luongKmPhiTinhChuyen;
        entry.tongHop.phiDau += phiDauChuyen;
        entry.tongHop.epassPhaBen += epassChuyen;
        entry.tongHop.kmNoiO += kmNoiOChuyen;
        entry.tongHop.kmNgoaiO += kmNgoaiOChuyen;

        // 2. NGÀNH SƠN (Kho 41)
        const hasSon = (Number(r.taiSon) || 0) > 0 || luongSlSon > 0;
        if (hasSon) {
            entry.son.luongSanLuong += luongSlSon;
            entry.son.luongKmVaPhiTinh += Math.round(luongKmPhiTinhChuyen * tyLeSon);
            entry.son.phiDau += Math.round(phiDauChuyen * tyLeSon);
            entry.son.epassPhaBen += Math.round(epassChuyen * tyLeSon);
            entry.son.kmNoiO += kmNoiOChuyen;
            entry.son.kmNgoaiO += kmNgoaiOChuyen;
        }

        // 3. NGÀNH THIẾT BỊ VỆ SINH (Kho 61, 69)
        const hasTbvs = (Number(r.taiTbvs) || 0) > 0 || luongSlTbvs > 0;
        if (hasTbvs) {
            entry.tbvs.luongSanLuong += luongSlTbvs;
            entry.tbvs.luongKmVaPhiTinh += Math.round(luongKmPhiTinhChuyen * tyLeTbvs);
            entry.tbvs.phiDau += Math.round(phiDauChuyen * tyLeTbvs);
            entry.tbvs.epassPhaBen += Math.round(epassChuyen * tyLeTbvs);
            entry.tbvs.kmNoiO += kmNoiOChuyen;
            entry.tbvs.kmNgoaiO += kmNgoaiOChuyen;
        }
    });

    const danhSachXe = Array.from(mapXe.values()).sort((a, b) =>
        a.tongHop.bienSo.localeCompare(b.tongHop.bienSo, "vi")
    );

    const hoanTatBang = (list) => {
        const rowsWithTotal = list
            .filter(
                (item) =>
                    item.luongSanLuong !== 0 ||
                    item.luongKmVaPhiTinh !== 0 ||
                    item.phiDau !== 0 ||
                    item.epassPhaBen !== 0 ||
                    item.kmNoiO !== 0 ||
                    item.kmNgoaiO !== 0
            )
            .map((item) => ({
                ...item,
                tong:
                    item.luongSanLuong +
                    item.luongKmVaPhiTinh +
                    item.phiDau +
                    item.epassPhaBen
            }));

        const tongCuoi = rowsWithTotal.reduce(
            (acc, cur) => {
                acc.luongSanLuong += cur.luongSanLuong;
                acc.luongKmVaPhiTinh += cur.luongKmVaPhiTinh;
                acc.phiDau += cur.phiDau;
                acc.epassPhaBen += cur.epassPhaBen;
                acc.tong += cur.tong;
                acc.kmNoiO += cur.kmNoiO;
                acc.kmNgoaiO += cur.kmNgoaiO;
                return acc;
            },
            {
                bienSo: "TỔNG CUỐI",
                luongSanLuong: 0,
                luongKmVaPhiTinh: 0,
                phiDau: 0,
                epassPhaBen: 0,
                tong: 0,
                kmNoiO: 0,
                kmNgoaiO: 0
            }
        );

        return { rows: rowsWithTotal, tongCuoi };
    };

    return {
        tongHop: hoanTatBang(danhSachXe.map((x) => x.tongHop)),
        son: hoanTatBang(danhSachXe.map((x) => x.son)),
        tbvs: hoanTatBang(danhSachXe.map((x) => x.tbvs))
    };
}

function moChonCheDoXuatPdf(btnPdf) {
    let popover = document.getElementById("popoverCheDoPdfPhanBo");
    if (popover) {
        popover.remove();
        return;
    }
    popover = document.createElement("div");
    popover.id = "popoverCheDoPdfPhanBo";
    popover.style.cssText =
        "position: fixed; z-index: 9999; background: #fff; border: 1px solid #cbd5e1; border-radius: 8px; padding: 7px; box-shadow: 0 6px 18px rgba(0,0,0,0.15); display: flex; flex-direction: column; gap: 5px; min-width: 175px; font-family: Arial, sans-serif;";
    if (btnPdf) {
        const rect = btnPdf.getBoundingClientRect();
        popover.style.top = `${Math.min(window.innerHeight - 105, rect.bottom + 6)}px`;
        popover.style.left = `${Math.max(8, Math.min(window.innerWidth - 190, rect.left))}px`;
    } else {
        popover.style.top = "80px";
        popover.style.left = "50%";
    }
    popover.innerHTML = `
        <div style="font-size:11px; font-weight:700; color:#0f172a; border-bottom:1px solid #e2e8f0; padding-bottom:4px;">
            Xuất PDF Bảng kê phân bổ
        </div>
        <button type="button" data-mode="tat-ca" style="text-align:left; padding:6px 8px; border:1px solid #bfdbfe; background:#eff6ff; color:#1e40af; border-radius:5px; font-size:11.5px; font-weight:600; cursor:pointer;">
            Tất cả (tất cả chuyến)
        </button>
        <button type="button" data-mode="tbvs" style="text-align:left; padding:6px 8px; border:1px solid #e9d5ff; background:#faf5ff; color:#7e22ce; border-radius:5px; font-size:11.5px; font-weight:600; cursor:pointer;">
            TBVS (chuyến có kho 61, 69)
        </button>
    `;
    popover.querySelectorAll("button[data-mode]").forEach((b) => {
        b.onclick = () => {
            const mode = b.getAttribute("data-mode") || "tat-ca";
            popover.remove();
            window.xuatPdfBangKePhanBo?.(mode);
        };
    });
    document.body.appendChild(popover);
    setTimeout(() => {
        const closeOutside = (ev) => {
            if (!popover.contains(ev.target) && ev.target !== btnPdf && !(btnPdf && btnPdf.contains(ev.target))) {
                popover.remove();
                document.removeEventListener("click", closeOutside);
            }
        };
        document.addEventListener("click", closeOutside);
    }, 0);
}

function ganNutXuatPdfVaoPanelPhanBo() {
    const btnTai = document.getElementById("btnTaiPhanBo");
    if (!btnTai || !btnTai.parentNode || document.getElementById("btnXuatPdfPhanBo")) return;
    const btnPdf = document.createElement("button");
    btnPdf.id = "btnXuatPdfPhanBo";
    btnPdf.type = "button";
    btnPdf.title = "Xuất PDF Bảng kê phân bổ phí xe";
    btnPdf.innerHTML = '<i class="fa-solid fa-file-pdf"></i> PDF';
    btnPdf.style.cssText =
        "padding: 8px 11px; border: none; border-radius: 8px; background: #dc2626; color: #fff; font-size: 12px; font-weight: 700; cursor: pointer; white-space: nowrap; display: inline-flex; align-items: center; gap: 4px;";
    btnPdf.addEventListener("click", () => {
        moChonCheDoXuatPdf(btnPdf);
    });
    btnTai.parentNode.insertBefore(btnPdf, btnTai.nextSibling);
}

export async function renderTabPhanBo({
    containerId = "noiDungTabPhanBo",
    dsDonVanChuyen = [],
    bienSoLoc = "",
    tuKhoaLoc = "",
    batBuocTaiLai = false
} = {}) {
    ganNutXuatPdfVaoPanelPhanBo();
    const container = document.getElementById(containerId);
    if (!container) return;
    container.innerHTML = `<div style="text-align:center; padding:16px; color:#64748b; font-size:12px;"><i class="fa-solid fa-spinner fa-spin"></i> Đang tính phân bổ chi phí...</div>`;
    try {
        const refData = await taiDuLieuPhuTroPhanBo(batBuocTaiLai);
        const { rows } = tinhDuLieuChiTietPhanBo(
            dsDonVanChuyen,
            refData,
            bienSoLoc,
            tuKhoaLoc,
            "tat-ca"
        );

        if (rows.length === 0) {
            container.innerHTML = `<div style="text-align:center; padding:18px; color:#64748b; font-size:12px;">Không có chuyến nào khớp bộ lọc.</div>`;
            return;
        }

        const duLieu3Bang = tongHopTheoPhuongTien(rows, refData);

        const fmtTien = (n) => Math.round(Number(n) || 0).toLocaleString("vi-VN");
        const fmtKm = (n) => {
            const num = Number(n) || 0;
            const hasDec = Math.abs(num % 1) > 0.0001;
            return num.toLocaleString("vi-VN", {
                minimumFractionDigits: hasDec ? 1 : 0,
                maximumFractionDigits: hasDec ? 1 : 0
            });
        };

        const renderBang = (tieuDe, mauHeader, mauNenHeader, mauTongCuoi, dataBang) => {
            const bodyRows =
                dataBang.rows.length === 0
                    ? `<tr><td colspan="8" style="text-align:center; padding:12px; color:#64748b; font-style:italic;">Không có dữ liệu phương tiện</td></tr>`
                    : dataBang.rows
                          .map(
                              (item) => `
                            <tr style="border-bottom:1px solid #e2e8f0; background:#fff;">
                                <td style="padding:7px 8px; font-weight:700; color:#0f172a; white-space:nowrap; position:sticky; left:0; background:#fff; z-index:1; border-right:1px solid #e2e8f0;">
                                    ${item.bienSo}
                                </td>
                                <td style="padding:7px 8px; text-align:right; color:#1e293b; white-space:nowrap;">${fmtTien(item.luongSanLuong)}</td>
                                <td style="padding:7px 8px; text-align:right; color:#1e293b; white-space:nowrap;">${fmtTien(item.luongKmVaPhiTinh)}</td>
                                <td style="padding:7px 8px; text-align:right; color:#1e293b; white-space:nowrap;">${fmtTien(item.phiDau)}</td>
                                <td style="padding:7px 8px; text-align:right; color:#1e293b; white-space:nowrap;">${fmtTien(item.epassPhaBen)}</td>
                                <td style="padding:7px 8px; text-align:right; font-weight:700; color:#dc2626; white-space:nowrap;">${fmtTien(item.tong)}</td>
                                <td style="padding:7px 8px; text-align:right; color:#334155; white-space:nowrap;">${fmtKm(item.kmNoiO)}</td>
                                <td style="padding:7px 8px; text-align:right; color:#334155; white-space:nowrap;">${fmtKm(item.kmNgoaiO)}</td>
                            </tr>
                        `
                          )
                          .join("");

            const tc = dataBang.tongCuoi;
            const totalRow = `
                <tr style="background:${mauTongCuoi}; font-weight:700; border-top:2px solid #94a3b8;">
                    <td style="padding:8px 8px; color:#0f172a; white-space:nowrap; position:sticky; left:0; background:${mauTongCuoi}; z-index:1; border-right:1px solid #cbd5e1;">
                        TỔNG CUỐI
                    </td>
                    <td style="padding:8px 8px; text-align:right; color:#0f172a; white-space:nowrap;">${fmtTien(tc.luongSanLuong)}</td>
                    <td style="padding:8px 8px; text-align:right; color:#0f172a; white-space:nowrap;">${fmtTien(tc.luongKmVaPhiTinh)}</td>
                    <td style="padding:8px 8px; text-align:right; color:#0f172a; white-space:nowrap;">${fmtTien(tc.phiDau)}</td>
                    <td style="padding:8px 8px; text-align:right; color:#0f172a; white-space:nowrap;">${fmtTien(tc.epassPhaBen)}</td>
                    <td style="padding:8px 8px; text-align:right; color:#b91c1c; white-space:nowrap;">${fmtTien(tc.tong)}</td>
                    <td style="padding:8px 8px; text-align:right; color:#0f172a; white-space:nowrap;">${fmtKm(tc.kmNoiO)}</td>
                    <td style="padding:8px 8px; text-align:right; color:#0f172a; white-space:nowrap;">${fmtKm(tc.kmNgoaiO)}</td>
                </tr>
            `;

            return `
                <div style="background:#fff; border:1px solid #cbd5e1; border-radius:10px; overflow:hidden; box-shadow:0 1px 3px rgba(0,0,0,0.05);">
                    <div style="padding:8px 12px; background:${mauNenHeader}; color:${mauHeader}; font-weight:700; font-size:12.5px; border-bottom:1px solid #cbd5e1; letter-spacing:0.2px;">
                        ${tieuDe}
                    </div>
                    <div style="overflow-x:auto; width:100%;">
                        <table style="width:100%; border-collapse:collapse; font-size:11.5px; min-width:740px;">
                            <thead>
                                <tr style="background:#f8fafc; color:#334155; border-bottom:1px solid #cbd5e1;">
                                    <th style="padding:7px 8px; text-align:left; font-weight:700; white-space:nowrap; position:sticky; left:0; background:#f8fafc; z-index:2; border-right:1px solid #e2e8f0;">
                                        Phương tiện
                                    </th>
                                    <th style="padding:7px 8px; text-align:right; font-weight:700; white-space:nowrap;">Lương sản lượng</th>
                                    <th style="padding:7px 8px; text-align:right; font-weight:700; min-width:135px;">Lương km<br><span style="font-weight:400; font-size:10px; color:#64748b;">(gồm lương km và phí tỉnh)</span></th>
                                    <th style="padding:7px 8px; text-align:right; font-weight:700; white-space:nowrap;">Phí dầu</th>
                                    <th style="padding:7px 8px; text-align:right; font-weight:700; white-space:nowrap;">Epass, Phà, Bến</th>
                                    <th style="padding:7px 8px; text-align:right; font-weight:700; color:#dc2626; white-space:nowrap;">TỔNG</th>
                                    <th style="padding:7px 8px; text-align:right; font-weight:700; white-space:nowrap;">Km nội ô</th>
                                    <th style="padding:7px 8px; text-align:right; font-weight:700; white-space:nowrap;">Km Ngoại ô</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${bodyRows}
                                ${totalRow}
                            </tbody>
                        </table>
                    </div>
                </div>
            `;
        };

        container.innerHTML = `
            <div style="display:flex; flex-direction:column; gap:14px;">
                ${renderBang("1. TỔNG HỢP", "#0f172a", "#e2e8f0", "#f1f5f9", duLieu3Bang.tongHop)}
                ${renderBang("2. NGÀNH SƠN", "#1e40af", "#dbeafe", "#eff6ff", duLieu3Bang.son)}
                ${renderBang("3. NGÀNH THIẾT BỊ VỆ SINH", "#6b21a8", "#f3e8ff", "#faf5ff", duLieu3Bang.tbvs)}
            </div>
        `;
    } catch (err) {
        console.error("Lỗi renderTabPhanBo:", err);
        container.innerHTML = `<div style="text-align:center; padding:16px; color:#dc2626; font-size:12px;">Lỗi tải dữ liệu phân bổ: ${err.message}</div>`;
    }
}

export async function xuatPdfBangKePhanBo(cheDoXuat = "tat-ca") {
    const mode = cheDoXuat === "tbvs" ? "tbvs" : "tat-ca";
    const btnPdf = document.getElementById("btnXuatPdfPhanBo");
    const oldHtml = btnPdf ? btnPdf.innerHTML : "";
    if (btnPdf) {
        btnPdf.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
        btnPdf.disabled = true;
    }
    try {
        const inputThang =
            document.getElementById("thangPhanBo") ||
            document.getElementById("thangVanChuyen");
        const now = new Date();
        let namNum = now.getFullYear();
        let thangNum = now.getMonth() + 1;
        if (inputThang && /^\d{4}-\d{2}$/.test(inputThang.value)) {
            const [y, m] = inputThang.value.split("-");
            namNum = parseInt(y, 10);
            thangNum = parseInt(m, 10);
        }
        const mm2 = String(thangNum).padStart(2, "0");
        let dsDon = Array.isArray(window._cachedVanChuyenData) ? window._cachedVanChuyenData : [];
        if (dsDon.length === 0 && typeof window.taiLichSuVanChuyen === "function") {
            await window.taiLichSuVanChuyen(thangNum, namNum);
            dsDon = Array.isArray(window._cachedVanChuyenData) ? window._cachedVanChuyenData : [];
        }
        const refData = await taiDuLieuPhuTroPhanBo(false);
        const { tongThang, bangKeChiTiet } = tinhDuLieuChiTietPhanBo(
            dsDon,
            refData,
            "",
            "",
            mode,
            true
        );
        const fmtInt = (v) => {
            if (v === "" || v === null || v === undefined) return "";
            const rounded = Math.round(Number(v) || 0);
            return rounded === 0 ? "" : rounded.toLocaleString("vi-VN");
        };
        const fmtKm = (v) => {
            if (v === "" || v === null || v === undefined) return "";
            const num = Number(v) || 0;
            if (num === 0) return "";
            const hasDec = Math.abs(num % 1) > 0.0001;
            return num.toLocaleString("vi-VN", {
                minimumFractionDigits: hasDec ? 1 : 0,
                maximumFractionDigits: hasDec ? 1 : 0
            });
        };
        const fmtDec2 = (v) => {
            if (v === "" || v === null || v === undefined) return "";
            const num = Number(v) || 0;
            if (num === 0) return "";
            return num.toLocaleString("vi-VN", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
            });
        };
        const fmtPct = (v) => {
            if (v === "" || v === null || v === undefined) return "";
            const num = Number(v) || 0;
            if (num === 0) return "";
            return `${num.toLocaleString("vi-VN", {
                minimumFractionDigits: 0,
                maximumFractionDigits: 1
            })}%`;
        };
        const sumTotals = {
            km: 0,
            tieuThuLit: 0,
            thanhTienDau: 0,
            luongKm: 0,
            phiTinh: 0,
            epassPhaBen: 0,
            luongSanLuong: 0,
            tongPhi: 0,
            phanBoTbvs: 0,
            trongTai: 0,
            trongTaiSon: 0,
            trongTaiTbvs: 0
        };
        bangKeChiTiet
            .filter((r) => r.isTongChuyen)
            .forEach((r) => {
                Object.keys(sumTotals).forEach((k) => {
                    sumTotals[k] += Number(r[k]) || 0;
                });
            });
        const pctTbvsTong =
            sumTotals.trongTaiSon + sumTotals.trongTaiTbvs > 0
                ? (sumTotals.trongTaiTbvs / (sumTotals.trongTaiSon + sumTotals.trongTaiTbvs)) * 100
                : 0;
        const dataRows = [...bangKeChiTiet];
        const minRows = 14;
        while (dataRows.length < minRows) {
            dataRows.push({ isEmpty: true });
        }
        const rowsHtml = dataRows
            .map((r) => {
                if (r.isEmpty) {
                    return `<tr>${"<td></td>".repeat(13)}<td>&nbsp;</td></tr>`;
                }
                const isKho41Detail = !r.isTongChuyen && String(r.kho || "").trim() === "41";
                const classes = [r.isTongChuyen ? "row-trip-sum" : "row-detail"];
                if (isKho41Detail) classes.push("row-kho41-italic");
                const lastColVal = r.isTongChuyen ? fmtInt(r.phanBoTbvs) : (r.chungTu || "");
                const lastColClass = r.isTongChuyen ? "txt-right num-cell" : "txt-left";
                const noiGiaoClass = r.isTongChuyen ? "txt-left" : "txt-left doi-tuong-cell";
                const khoClass = r.isTongChuyen ? "txt-center num-cell kho-trip-sum" : "txt-center num-cell";
                return `
                    <tr class="${classes.join(" ")}">
                        <td class="${noiGiaoClass}">${r.noiGiao || ""}</td>
                        <td class="txt-right num-cell">${fmtKm(r.km)}</td>
                        <td class="txt-right num-cell">${fmtDec2(r.tieuThuLit)}</td>
                        <td class="txt-right num-cell">${fmtInt(r.donGiaDau)}</td>
                        <td class="txt-right num-cell">${fmtInt(r.thanhTienDau)}</td>
                        <td class="txt-right num-cell">${fmtInt(r.luongKm)}</td>
                        <td class="txt-right num-cell">${fmtInt(r.phiTinh)}</td>
                        <td class="txt-right num-cell">${fmtInt(r.epassPhaBen)}</td>
                        <td class="txt-right num-cell">${fmtInt(r.luongSanLuong)}</td>
                        <td class="txt-right num-cell">${fmtInt(r.tongPhi)}</td>
                        <td class="${khoClass}">${r.kho || ""}</td>
                        <td class="txt-right num-cell">${fmtInt(r.trongTai)}</td>
                        <td class="txt-right num-cell">${fmtPct(r.pctTbvs)}</td>
                        <td class="${lastColClass}">${lastColVal}</td>
                    </tr>
                `;
            })
            .join("");
        // Tổng hợp chi phí ngành TBVS (lấy đúng lương sản lượng của TBVS, không chia theo tỷ trọng)
        const tongHopTbvsCuoiThang =
            tongThang.tbvs.phiDau +
            tongThang.tbvs.luongKm +
            tongThang.tbvs.phiTinh +
            tongThang.tbvs.epassPhaBen +
            tongThang.tbvs.luongSanLuong;
        const labelCheDo = mode === "tbvs" ? "TBVS (Kho 61, 69)" : "Tất cả phương tiện";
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
                <title>Bảng Kê Phân Bổ Phí Xe Tháng ${mm2}/${namNum} - ${labelCheDo}</title>
                <style>
                    @page {
                        size: A4 landscape;
                        margin: 8mm 8mm 8mm 8mm;
                    }
                    body {
                        font-family: "Times New Roman", Times, serif;
                        font-size: 11.5px;
                        color: #000;
                        margin: 0;
                        padding: 0;
                    }
                    .company-header {
                        font-weight: bold;
                        font-size: 11.5px;
                        line-height: 1.25;
                        text-align: left;
                    }
                    .doc-title {
                        text-align: center;
                        font-weight: bold;
                        font-size: 15.5px;
                        margin: 4px 0 6px 0;
                        text-transform: uppercase;
                    }
                    .receiver-block {
                        font-size: 11.5px;
                        line-height: 1.35;
                        margin-bottom: 5px;
                    }
                    table {
                        width: 100%;
                        border-collapse: collapse;
                        table-layout: fixed;
                    }
                    th, td {
                        border: 1px solid #000;
                        padding: 2px 2px;
                        font-size: 9.8px;
                        line-height: 1.15;
                        word-wrap: break-word;
                    }
                    td.doi-tuong-cell {
                        font-size: 9.0px !important;
                    }
                    td.num-cell, .row-total td {
                        font-size: 9.8px;
                    }
                    td.kho-trip-sum {
                        font-size: 7px !important;
                    }
                    th {
                        background-color: #bfbfbf !important;
                        -webkit-print-color-adjust: exact;
                        print-color-adjust: exact;
                        font-weight: bold;
                        text-align: center;
                    }
                    th.sub-header-split {
                        background-color: #e5e7eb !important;
                        -webkit-print-color-adjust: exact;
                        print-color-adjust: exact;
                        color: #111827;
                        font-weight: normal;
                        font-size: 10px;
                    }
                    .row-detail td {
                        border: 0.4px solid #64748b !important;
                    }
                    .row-trip-sum td {
                        background-color: #e5e7eb !important;
                        -webkit-print-color-adjust: exact;
                        print-color-adjust: exact;
                        font-weight: bold;
                        border: 1.4px solid #000 !important;
                    }
                    .row-kho41-italic,
                    .row-kho41-italic td {
                        font-style: italic !important;
                    }
                    .txt-left { text-align: left; }
                    .txt-right { text-align: right; }
                    .txt-center { text-align: center; }
                    .row-total td {
                        background-color: #a6a6a6 !important;
                        -webkit-print-color-adjust: exact;
                        print-color-adjust: exact;
                        font-weight: bold;
                    }
                    .sub-section-title {
                        margin-top: 8px;
                        border: 1px solid #000;
                        border-bottom: none;
                        padding: 2px 4px;
                        text-align: center;
                        font-weight: bold;
                        font-size: 11px;
                        background-color: #bfbfbf !important;
                        -webkit-print-color-adjust: exact;
                        print-color-adjust: exact;
                    }
                    .summary-tbvs td {
                        font-weight: bold;
                        text-align: right;
                        padding: 3px 4px;
                        font-size: 11px;
                    }
                    .footer-sign {
                        margin-top: 10px;
                        width: 100%;
                    }
                    .sign-cols {
                        display: flex;
                        justify-content: space-around;
                        text-align: center;
                        font-weight: bold;
                        font-size: 11.5px;
                    }
                    @media print {
                        .no-print { display: none !important; }
                    }
                </style>
            </head>
            <body>
                <div class="no-print" style="background:#f1f5f9; padding:6px 10px; margin-bottom:8px; border-bottom:1px solid #cbd5e1; display:flex; justify-content:space-between; align-items:center; font-family:Arial,sans-serif;">
                    <span style="font-size:11.5px; color:#334155;">Bảng kê phân bổ phí xe tháng <b>${mm2}/${namNum}</b> — Chế độ: <b>${labelCheDo}</b></span>
                    <button onclick="window.close()" style="background:#334155; color:#fff; border:none; padding:4px 10px; border-radius:4px; font-size:11.5px; cursor:pointer;">Đóng</button>
                </div>
                <div class="company-header">
                    CÔNG TY CỔ PHẦN VẬT TƯ HẬU GIANG<br>
                    PHÒNG KINH DOANH SƠN
                </div>
                <div class="doc-title">BẢNG KÊ PHÂN BỔ PHÍ XE THÁNG ${mm2}/${namNum}</div>
                <div class="receiver-block">
                    <div><strong>Kính gửi: PHÒNG KINH DOANH THIẾT BỊ VỆ SINH</strong></div>
                    <div>Phòng Kinh Doanh Sơn xin gửi bảng kê chi tiết vận chuyển trong tháng cụ thể như sau:</div>
                </div>
                <table>
                    <thead>
                        <tr>
                            <th rowspan="3" style="width: 24.4%;">NƠI GIAO</th>
                            <th rowspan="3" style="width: 3.0%;">KM</th>
                            <th colspan="3" style="width: 15.8%;">PHÍ DẦU</th>
                            <th rowspan="2" style="width: 5.2%;">LƯƠNG KM<br>(đ)</th>
                            <th rowspan="2" style="width: 5.2%;">PHÍ TỈNH<br>(đ)</th>
                            <th rowspan="2" style="width: 5.5%;">EPASS<br>PHÀ, BẾN<br>(đ)</th>
                            <th rowspan="2" style="width: 6.2%;">LƯƠNG<br>SẢN LƯỢNG<br>(đ)</th>
                            <th rowspan="2" style="width: 6.4%;">TỔNG PHÍ<br>(đ)</th>
                            <th rowspan="3" style="width: 4.0%;">KHO</th>
                            <th colspan="2" rowspan="2" style="width: 8.5%;">TRỌNG TẢI</th>
                            <th rowspan="3" style="width: 10.8%;">PHÂN BỔ TBVS<br><span style="font-weight:normal; font-size:9.0px;">CHỨNG TỪ</span></th>
                        </tr>
                        <tr>
                            <th style="width: 4.8%;">Tiêu thụ<br>(lít)</th>
                            <th style="width: 4.0%;">Đơn giá<br>(đ)</th>
                            <th style="width: 7.0%;">Thành tiền<br>(đ)</th>
                        </tr>
                        <tr>
                            <th colspan="7" class="sub-header-split">(đã chia theo tải ngành)</th>
                            <th class="sub-header-split">(riêng)</th>
                            <th style="width: 4.4%;">Kg</th>
                            <th style="width: 4.1%;">%</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${rowsHtml}
                        <tr class="row-total">
                            <td class="txt-center">TỔNG</td>
                            <td class="txt-right">${fmtKm(sumTotals.km)}</td>
                            <td class="txt-right">${fmtDec2(sumTotals.tieuThuLit)}</td>
                            <td class="txt-right"></td>
                            <td class="txt-right">${fmtInt(sumTotals.thanhTienDau)}</td>
                            <td class="txt-right">${fmtInt(sumTotals.luongKm)}</td>
                            <td class="txt-right">${fmtInt(sumTotals.phiTinh)}</td>
                            <td class="txt-right">${fmtInt(sumTotals.epassPhaBen)}</td>
                            <td class="txt-right">${fmtInt(sumTotals.luongSanLuong)}</td>
                            <td class="txt-right">${fmtInt(sumTotals.tongPhi)}</td>
                            <td></td>
                            <td class="txt-right">${fmtInt(sumTotals.trongTai)}</td>
                            <td class="txt-right">${fmtPct(pctTbvsTong)}</td>
                            <td class="txt-right">${fmtInt(sumTotals.phanBoTbvs)}</td>
                        </tr>
                    </tbody>
                </table>
                <div class="sub-section-title">TỔNG HỢP PHÂN BỔ CHI PHÍ TRONG THÁNG NGÀNH THIẾT BỊ VỆ SINH</div>
                <table class="summary-tbvs">
                    <thead>
                        <tr>
                            <th style="width: 16.6%;">PHÍ DẦU</th>
                            <th style="width: 16.6%;">LƯƠNG KM</th>
                            <th style="width: 16.6%;">PHÍ TỈNH</th>
                            <th style="width: 16.6%;">EPAS, PHÀ, BẾN</th>
                            <th style="width: 16.8%;">LƯƠNG SẢN LƯỢNG</th>
                            <th style="width: 16.8%;">TỔNG</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td>${fmtInt(tongThang.tbvs.phiDau)}</td>
                            <td>${fmtInt(tongThang.tbvs.luongKm)}</td>
                            <td>${fmtInt(tongThang.tbvs.phiTinh)}</td>
                            <td>${fmtInt(tongThang.tbvs.epassPhaBen)}</td>
                            <td>${fmtInt(tongThang.tbvs.luongSanLuong)}</td>
                            <td>${fmtInt(tongHopTbvsCuoiThang)}</td>
                        </tr>
                    </tbody>
                </table>
                <div class="footer-sign">
                    <div class="sign-cols">
                        <div style="width: 33%;">PHÒNG KINH DOANH SƠN</div>
                        <div style="width: 33%;">PHÒNG KINH DOANH TBVS</div>
                        <div style="width: 33%;">NGƯỜI LẬP BẢNG</div>
                    </div>
                </div>
            </body>
            </html>
        `);
        printWindow.document.close();
    } catch (err) {
        console.error("Lỗi xuất PDF bảng kê phân bổ:", err);
        alert("Lỗi khi xuất PDF bảng kê phân bổ: " + err.message);
    } finally {
        if (btnPdf) {
            btnPdf.innerHTML = oldHtml;
            btnPdf.disabled = false;
        }
    }
}

window.renderTabPhanBo = renderTabPhanBo;
window.taiDuLieuPhuTroPhanBo = taiDuLieuPhuTroPhanBo;
window.xuatPdfBangKePhanBo = xuatPdfBangKePhanBo;
