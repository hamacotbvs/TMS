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
        .replace(/(^|\s|[-/,(])([a-zàáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ])/giu, (m, p, c) => p + c.toLocaleUpperCase("vi-VN"));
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

function layNganhTheoKhoXuat(khoXuat) {
    const kho = khoXuat !== undefined && khoXuat !== null ? String(khoXuat).trim() : "";
    if (kho === "41") return "Sơn";
    if (kho === "61" || kho === "69") return "TBVS";
    return "Khác";
}

function layNguongNoiO(ptList, bienSo, dateObj) {
    const xeClean = String(bienSo || "").trim().toUpperCase();
    const list = (ptList || []).filter(
        (p) => String(p.bienSo || p.id || "").trim().toUpperCase() === xeClean
    );
    if (list.length === 0) return 60;

    list.sort((a, b) => (a._dateApDung?.getTime() || 0) - (b._dateApDung?.getTime() || 0));
    let chosen = list[0];

    if (dateObj && !Number.isNaN(dateObj.getTime())) {
        for (const cfg of list) {
            if (cfg._dateApDung && cfg._dateApDung <= dateObj) {
                chosen = cfg;
            }
        }
    }

    const noiO = Number(chosen.noiO);
    return Number.isNaN(noiO) ? 60 : noiO;
}

function timCoCauLuong(cocauList, taiXe, dateObj) {
    const targetKey = chuanHoaKeyTen(taiXe);
    if (!targetKey || !Array.isArray(cocauList) || cocauList.length === 0) return null;

    const candidates = cocauList.filter((c) => {
        const cKey = chuanHoaKeyTen(c._tenKey || c.taiXe || c.hoTen || c.tenTaiXe || c.id || "");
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

function tinhKmDiVeChoPhiTinh(trip, allTrips, fallbackKm = 0) {
    const sorted = [...(trip.dons || [])].sort((a, b) => layGiaTriKmKetThuc(a) - layGiaTriKmKetThuc(b));
    let kmDi = 0;
    let kmVe = 0;

    if (sorted.length > 0) {
        const rawBD = sorted[0].kmBatDauGiaoHang;
        const rawKT = sorted[sorted.length - 1].kmKetThucGiaoHang;
        const hasBD = rawBD !== undefined && rawBD !== null && String(rawBD).trim() !== "";
        const hasKT = rawKT !== undefined && rawKT !== null && String(rawKT).trim() !== "";
        const kmBD = Number(rawBD);
        const kmKT = Number(rawKT);

        if (hasBD && hasKT && !Number.isNaN(kmBD) && !Number.isNaN(kmKT)) {
            kmDi = kmKT - kmBD;
        }

        if (hasKT && !Number.isNaN(kmKT) && Array.isArray(allTrips)) {
            const idx = allTrips.findIndex((t) => t.key === trip.key);
            if (idx >= 0) {
                for (let i = idx + 1; i < allTrips.length; i++) {
                    const nextTrip = allTrips[i];
                    if (nextTrip.bienSo === trip.bienSo && Array.isArray(nextTrip.dons) && nextTrip.dons.length > 0) {
                        const nextSorted = [...nextTrip.dons].sort((a, b) => layGiaTriKmKetThuc(a) - layGiaTriKmKetThuc(b));
                        const rawBDSau = nextSorted[0].kmBatDauGiaoHang;
                        const hasBDSau = rawBDSau !== undefined && rawBDSau !== null && String(rawBDSau).trim() !== "";
                        const kmBDSau = Number(rawBDSau);
                        if (hasBDSau && !Number.isNaN(kmBDSau)) {
                            kmVe = kmBDSau - kmKT;
                        }
                        break;
                    }
                }
            }
        }
    }

    const tong = kmDi + kmVe;
    return tong > 0 ? tong : (Number(fallbackKm) || 0);
}

function tinhPhiTinhChuyen(trip, allTrips, kmChuyen, nguongNoiO, dsTaiXe, dsGiaoNhan) {
    const dons = trip.dons || [];
    const khoiLuongKg = dons.reduce((sum, d) => {
        const tai = Number(d.tTai);
        if (!Number.isNaN(tai) && d.tTai !== undefined && d.tTai !== null && String(d.tTai).trim() !== "") {
            return sum + tai;
        }
        return sum + (Number(d.sonTbvsKg) || 0) + (Number(d.botTretKg) || 0);
    }, 0);

    const kmDiVe = tinhKmDiVeChoPhiTinh(trip, allTrips, kmChuyen);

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

    const ptList = [];
    ptSnap.forEach((d) => {
        const data = d.data() || {};
        ptList.push({
            id: d.id,
            ...data,
            _dateApDung: parseDateObj(data.ngayApDung) || new Date(2000, 0, 1)
        });
    });

    const cocauList = [];
    clSnap.forEach((d) => {
        const data = d.data() || {};
        const docPrefix = d.id.split("_")[0] || d.id;
        cocauList.push({
            id: d.id,
            ...data,
            _tenKey: data.taiXe || data.hoTen || data.tenTaiXe || docPrefix,
            _dateApDung: parseDateObj(data.ngayApDung || data.tuNgay) || new Date(2000, 0, 1)
        });
    });

    const nhienLieuList = [];
    nlSnap.forEach((d) => {
        const data = d.data() || {};
        const dateDo =
            parseDateObj(data.ngayDo) ||
            (data.nam && data.thang
                ? new Date(Number(data.nam), Number(data.thang) - 1, 1)
                : new Date(2000, 0, 1));
        nhienLieuList.push({
            id: d.id,
            ...data,
            _dateDo: dateDo
        });
    });

    const epassList = [];
    epSnap.forEach((d) => epassList.push({ id: d.id, ...(d.data() || {}) }));

    const benCauPhaList = [];
    bcpSnap.forEach((d) => benCauPhaList.push({ id: d.id, ...(d.data() || {}) }));

    _refCache = { ptList, cocauList, nhienLieuList, epassList, benCauPhaList };
    _refCacheTime = Date.now();
    return _refCache;
}

function tinhDuLieuChiTietPhanBo(dsDonVanChuyen = [], refData = {}, bienSoLoc = "", tuKhoaLoc = "") {
    const keySearch = loaiBoDau(tuKhoaLoc);
    let donsHopLe = (dsDonVanChuyen || []).filter(laDonDaGiao);

    if (bienSoLoc) {
        donsHopLe = donsHopLe.filter((d) =>
            String(d.phuongTien || "").toLowerCase().includes(bienSoLoc.toLowerCase())
        );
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

    const dsChuyen = Object.values(tripMap).sort((a, b) => {
        const ta = a.dateObj?.getTime() || 0;
        const tb = b.dateObj?.getTime() || 0;
        if (ta !== tb) return ta - tb;
        if (a.bienSo !== b.bienSo) return a.bienSo.localeCompare(b.bienSo);
        return a.soChuyen - b.soChuyen;
    });

    const tongThang = {
        soChuyen: dsChuyen.length,
        tTaiSon: 0,
        tTaiTbvs: 0,
        tongPhi: 0,
        son: { tongPhi: 0 },
        tbvs: { phiDau: 0, luongKm: 0, phiTinh: 0, epassPhaBen: 0, tongPhi: 0 }
    };

    const bangKeChiTiet = [];

    const rows = dsChuyen.map((trip) => {
        trip.dons.sort((a, b) => layGiaTriKmKetThuc(a) - layGiaTriKmKetThuc(b));

        const donCoKm = trip.dons.find(
            (d) => d.kmChuyen !== undefined && d.kmChuyen !== null && !Number.isNaN(Number(d.kmChuyen))
        );
        let kmChuyen = donCoKm ? Number(donCoKm.kmChuyen) : 0;
        if (!donCoKm && trip.dons.length > 0) {
            const kmBD = Number(trip.dons[0].kmBatDauGiaoHang) || 0;
            const kmKT = Number(trip.dons[trip.dons.length - 1].kmKetThucGiaoHang) || 0;
            kmChuyen = Math.max(0, kmKT - kmBD);
        }

        const donCoNhienLieu = trip.dons.find(
            (d) =>
                d.tieuHaoNhienLieu !== undefined &&
                d.tieuHaoNhienLieu !== null &&
                !Number.isNaN(Number(d.tieuHaoNhienLieu))
        );
        const tieuHaoLit = donCoNhienLieu ? Number(donCoNhienLieu.tieuHaoNhienLieu) : 0;

        let taiSon = 0;
        let taiTbvs = 0;
        let taiKhac = 0;
        trip.dons.forEach((d) => {
            const tai = Number(d.tTai) || 0;
            const nganh = layNganhTheoKhoXuat(d.khoXuat);
            if (nganh === "Sơn") taiSon += tai;
            else if (nganh === "TBVS") taiTbvs += tai;
            else taiKhac += tai;
        });
        const tongTaiChuyen = taiSon + taiTbvs + taiKhac;

        const noiO = layNguongNoiO(refData.ptList, trip.bienSo, trip.dateObj);
        const dsTaiXe = Array.from(trip.taiXeSet);
        const dsGiaoNhan = Array.from(trip.giaoNhanSet);
        const taiXeLabel = dsTaiXe.length > 0 ? dsTaiXe.join(", ") : "Chưa gán TX";
        const cocauTx = timCoCauLuong(refData.cocauList, dsTaiXe[0] || "", trip.dateObj);
        const isNoiO = kmChuyen <= noiO;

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

        const phiTinhChuyen = tinhPhiTinhChuyen(
            trip,
            dsChuyen,
            kmChuyen,
            noiO,
            dsTaiXe,
            dsGiaoNhan
        );

        const tongPhiChuyen = luongKmChuyen + phiDauChuyen + epassPhaBenChuyen + phiTinhChuyen;

        const tongTaiPhanBo = taiSon + taiTbvs;
        const tyLeTbvsFrac = tongTaiPhanBo > 0 ? taiTbvs / tongTaiPhanBo : 0;
        const tyLeSonFrac = tongTaiPhanBo > 0 ? taiSon / tongTaiPhanBo : 0;

        const phanBoTbvsChuyen = Math.round(tongPhiChuyen * tyLeTbvsFrac);
        const phiSon = Math.max(0, tongPhiChuyen - phanBoTbvsChuyen);

        const tbvsPhiDau = Math.round(phiDauChuyen * tyLeTbvsFrac);
        const tbvsLuongKm = Math.round(luongKmChuyen * tyLeTbvsFrac);
        const tbvsPhiTinh = Math.round(phiTinhChuyen * tyLeTbvsFrac);
        const tbvsEpassPhaBen = Math.round(epassPhaBenChuyen * tyLeTbvsFrac);

        tongThang.tTaiSon += taiSon;
        tongThang.tTaiTbvs += taiTbvs;
        tongThang.tongPhi += tongPhiChuyen;
        tongThang.son.tongPhi += phiSon;
        tongThang.tbvs.phiDau += tbvsPhiDau;
        tongThang.tbvs.luongKm += tbvsLuongKm;
        tongThang.tbvs.phiTinh += tbvsPhiTinh;
        tongThang.tbvs.epassPhaBen += tbvsEpassPhaBen;
        tongThang.tbvs.tongPhi += phanBoTbvsChuyen;

        // Gom nhóm theo từng đơn trong chuyến giống cấu trúc BẢNG KÊ VẬN CHUYỂN THÁNG
        const groupedStops = [];
        const stopIndexMap = {};
        const totalTaiDon = trip.dons.reduce((s, d) => s + (Number(d.tTai) || 0), 0);
        const donCount = trip.dons.length || 1;

        trip.dons.forEach((don, idx) => {
            const taiDon = Number(don.tTai) || 0;
            const ratioDon = totalTaiDon > 0 ? taiDon / totalTaiDon : 1 / donCount;
            const nganhDon = layNganhTheoKhoXuat(don.khoXuat);

            const kmDon =
                idx === donCount - 1
                    ? Math.max(0, kmChuyen - trip.dons.slice(0, -1).reduce((s, d) => s + (Number(d.kmDonTinh) || 0), 0))
                    : Math.round(kmChuyen * ratioDon * 10) / 10;
            don.kmDonTinh = kmDon;

            const dt = don.doiTuong ? vietHoaChuCaiDau(don.doiTuong) : "";
            const kho = don.khoXuat !== undefined && don.khoXuat !== null ? String(don.khoXuat).trim() : "";
            const ct = layChungTuDon(don);
            const groupKey = `${dt}___${kho}`;

            const taiSonDon = nganhDon === "Sơn" ? taiDon : 0;
            const taiTbvsDon = nganhDon === "TBVS" ? taiDon : 0;

            if (stopIndexMap[groupKey] === undefined) {
                stopIndexMap[groupKey] = groupedStops.length;
                groupedStops.push({
                    noiGiao: dt,
                    kho,
                    km: kmDon,
                    tieuThuLit: tieuHaoLit * ratioDon,
                    donGiaDau,
                    thanhTienDau: phiDauChuyen * ratioDon,
                    luongKm: luongKmChuyen * ratioDon,
                    phiTinh: phiTinhChuyen * ratioDon,
                    epassPhaBen: epassPhaBenChuyen * ratioDon,
                    tongPhi: tongPhiChuyen * ratioDon,
                    trongTaiSon: taiSonDon,
                    trongTaiTbvs: taiTbvsDon,
                    chungTuList: ct ? [ct] : []
                });
            } else {
                const g = groupedStops[stopIndexMap[groupKey]];
                g.km += kmDon;
                g.tieuThuLit += tieuHaoLit * ratioDon;
                g.thanhTienDau += phiDauChuyen * ratioDon;
                g.luongKm += luongKmChuyen * ratioDon;
                g.phiTinh += phiTinhChuyen * ratioDon;
                g.epassPhaBen += epassPhaBenChuyen * ratioDon;
                g.tongPhi += tongPhiChuyen * ratioDon;
                g.trongTaiSon += taiSonDon;
                g.trongTaiTbvs += taiTbvsDon;
                if (ct && !g.chungTuList.includes(ct)) {
                    g.chungTuList.push(ct);
                }
            }
        });

        // 1. Dòng tổng của chuyến (giống dòng tổng từng chuyến trong BẢNG KÊ VẬN CHUYỂN THÁNG)
        bangKeChiTiet.push({
            isTongChuyen: true,
            bienSo: trip.bienSo,
            ngayStr: trip.ngayStr,
            soChuyen: trip.soChuyen,
            noiGiao: `${trip.ngayStr} - ${trip.bienSo} - CHUYẾN ${trip.soChuyen}`,
            kho: "",
            km: kmChuyen,
            tieuThuLit: tieuHaoLit,
            donGiaDau,
            thanhTienDau: phiDauChuyen,
            luongKm: luongKmChuyen,
            phiTinh: phiTinhChuyen,
            epassPhaBen: epassPhaBenChuyen,
            tongPhi: tongPhiChuyen,
            trongTaiSon: taiSon,
            trongTaiTbvs: taiTbvs,
            pctTbvs: tyLeTbvsFrac * 100,
            phanBoTbvs: phanBoTbvsChuyen,
            chungTu: ""
        });

        // 2. Các dòng chi tiết bên dưới chuyến
        groupedStops.forEach((stop) => {
            const tongTaiStop = stop.trongTaiSon + stop.trongTaiTbvs;
            const pctTbvsStop = tongTaiStop > 0 ? (stop.trongTaiTbvs / tongTaiStop) * 100 : tyLeTbvsFrac * 100;
            const phanBoTbvsStop = Math.round(stop.tongPhi * (pctTbvsStop / 100));

            bangKeChiTiet.push({
                isTongChuyen: false,
                bienSo: trip.bienSo,
                ngayStr: trip.ngayStr,
                soChuyen: trip.soChuyen,
                noiGiao: stop.noiGiao,
                kho: stop.kho,
                km: stop.km,
                tieuThuLit: stop.tieuThuLit,
                donGiaDau: stop.donGiaDau,
                thanhTienDau: stop.thanhTienDau,
                luongKm: stop.luongKm,
                phiTinh: stop.phiTinh,
                epassPhaBen: stop.epassPhaBen,
                tongPhi: stop.tongPhi,
                trongTaiSon: stop.trongTaiSon,
                trongTaiTbvs: stop.trongTaiTbvs,
                pctTbvs: pctTbvsStop,
                phanBoTbvs: phanBoTbvsStop,
                chungTu: stop.chungTuList.join(", ")
            });
        });

        return {
            ...trip,
            taiXeLabel,
            kmChuyen,
            taiSon,
            taiTbvs,
            tongPhiChuyen,
            phiSon,
            phiTbvs: phanBoTbvsChuyen,
            tyLeSonPct: (tyLeSonFrac * 100).toFixed(0),
            tyLeTbvsPct: (tyLeTbvsFrac * 100).toFixed(0)
        };
    });

    return { rows, tongThang, bangKeChiTiet };
}

function ganNutXuatPdfVaoPanelPhanBo() {
    const btnTai = document.getElementById("btnTaiPhanBo");
    if (!btnTai || !btnTai.parentNode || document.getElementById("btnXuatPdfPhanBo")) return;

    const btnPdf = document.createElement("button");
    btnPdf.id = "btnXuatPdfPhanBo";
    btnPdf.type = "button";
    btnPdf.title = "Xuất PDF Bảng kê phân bổ phí xe (tất cả phương tiện)";
    btnPdf.innerHTML = '<i class="fa-solid fa-file-pdf"></i> PDF';
    btnPdf.style.cssText =
        "padding: 8px 11px; border: none; border-radius: 8px; background: #dc2626; color: #fff; font-size: 12px; font-weight: 700; cursor: pointer; white-space: nowrap; display: inline-flex; align-items: center; gap: 4px;";
    btnPdf.addEventListener("click", () => {
        window.xuatPdfBangKePhanBo?.();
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
        const { rows, tongThang } = tinhDuLieuChiTietPhanBo(
            dsDonVanChuyen,
            refData,
            bienSoLoc,
            tuKhoaLoc
        );

        const fmtVnd = (n) => `${Math.round(Number(n) || 0).toLocaleString("vi-VN")} đ`;
        const fmtNum = (n, dec = 0) =>
            (Number(n) || 0).toLocaleString("vi-VN", {
                minimumFractionDigits: dec,
                maximumFractionDigits: dec
            });

        const summaryHtml = `
            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px 12px; margin-bottom:10px; font-size:12px;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; font-weight:700; color:#0f172a;">
                    <span>Tổng chi phí (${tongThang.soChuyen} chuyến)</span>
                    <span style="color:#dc2626;">${fmtVnd(tongThang.tongPhi)}</span>
                </div>
                <div style="display:flex; justify-content:space-between; align-items:center; padding:4px 0; border-top:1px dashed #e2e8f0; color:#1d4ed8;">
                    <span>Sơn (Kho 41 • ${fmtNum(tongThang.tTaiSon)} kg)</span>
                    <strong>${fmtVnd(tongThang.son.tongPhi)}</strong>
                </div>
                <div style="display:flex; justify-content:space-between; align-items:center; padding:4px 0; border-top:1px dashed #e2e8f0; color:#7e22ce;">
                    <span>TBVS (Kho 61/69 • ${fmtNum(tongThang.tTaiTbvs)} kg)</span>
                    <strong>${fmtVnd(tongThang.tbvs.tongPhi)}</strong>
                </div>
            </div>
        `;

        const listHtml =
            rows.length === 0
                ? `<div style="text-align:center; padding:18px; color:#64748b; font-size:12px;">Không có chuyến nào khớp bộ lọc.</div>`
                : rows
                      .map(
                          (r) => `
                    <div style="background:#fff; border:1px solid #e2e8f0; border-radius:10px; padding:9px 11px; display:flex; flex-direction:column; gap:5px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; font-size:12px; font-weight:700; color:#0f172a;">
                            <span>${r.ngayStr} • ${r.bienSo} (Chuyến ${r.soChuyen})</span>
                            <span style="color:#dc2626;">${fmtVnd(r.tongPhiChuyen)}</span>
                        </div>
                        <div style="font-size:11px; color:#64748b;">
                            TX: ${r.taiXeLabel} • ${fmtNum(r.kmChuyen, 1)} km
                        </div>
                        <div style="display:flex; justify-content:space-between; gap:8px; font-size:11px; padding-top:4px; border-top:1px solid #f1f5f9;">
                            <span style="color:#1d4ed8;">Sơn (${r.tyLeSonPct}%): <strong>${fmtVnd(r.phiSon)}</strong></span>
                            <span style="color:#7e22ce;">TBVS (${r.tyLeTbvsPct}%): <strong>${fmtVnd(r.phiTbvs)}</strong></span>
                        </div>
                    </div>
                `
                      )
                      .join("");

        container.innerHTML = `
            ${summaryHtml}
            <div style="display:flex; flex-direction:column; gap:8px; max-height:420px; overflow-y:auto;">
                ${listHtml}
            </div>
        `;
    } catch (err) {
        console.error("Lỗi renderTabPhanBo:", err);
        container.innerHTML = `<div style="text-align:center; padding:16px; color:#dc2626; font-size:12px;">Lỗi tải dữ liệu phân bổ: ${err.message}</div>`;
    }
}

export async function xuatPdfBangKePhanBo() {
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
        const ngayCuoiThang = new Date(namNum, thangNum, 0).getDate();

        let dsDon = Array.isArray(window._cachedVanChuyenData) ? window._cachedVanChuyenData : [];
        if (dsDon.length === 0 && typeof window.taiLichSuVanChuyen === "function") {
            await window.taiLichSuVanChuyen(thangNum, namNum);
            dsDon = Array.isArray(window._cachedVanChuyenData) ? window._cachedVanChuyenData : [];
        }

        const refData = await taiDuLieuPhuTroPhanBo(false);
        const { tongThang, bangKeChiTiet } = tinhDuLieuChiTietPhanBo(dsDon, refData, "", "");

        const fmtInt = (v) => Math.round(Number(v) || 0).toLocaleString("vi-VN");
        const fmtDec2 = (v) =>
            (Number(v) || 0).toLocaleString("vi-VN", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
            });
        const fmtPct = (v) =>
            `${(Number(v) || 0).toLocaleString("vi-VN", {
                minimumFractionDigits: 0,
                maximumFractionDigits: 1
            })}%`;

        let tongKm = 0;
        let tongLit = 0;
        let tongTienDau = 0;
        let tongLuongKm = 0;
        let tongPhiTinh = 0;
        let tongEpassPhaBen = 0;
        let tongPhi = 0;
        let tongTaiSon = 0;
        let tongTaiTbvs = 0;
        let tongPhanBoTbvs = 0;

        // Cộng tổng từ các dòng tổng chuyến để tránh cộng trùng các dòng chi tiết bên dưới
        const tongChuyenRows = bangKeChiTiet.filter((r) => r.isTongChuyen);
        tongChuyenRows.forEach((r) => {
            tongKm += Number(r.km) || 0;
            tongLit += Number(r.tieuThuLit) || 0;
            tongTienDau += Number(r.thanhTienDau) || 0;
            tongLuongKm += Number(r.luongKm) || 0;
            tongPhiTinh += Number(r.phiTinh) || 0;
            tongEpassPhaBen += Number(r.epassPhaBen) || 0;
            tongPhi += Number(r.tongPhi) || 0;
            tongTaiSon += Number(r.trongTaiSon) || 0;
            tongTaiTbvs += Number(r.trongTaiTbvs) || 0;
            tongPhanBoTbvs += Number(r.phanBoTbvs) || 0;
        });

        const pctTbvsTong =
            tongTaiSon + tongTaiTbvs > 0 ? (tongTaiTbvs / (tongTaiSon + tongTaiTbvs)) * 100 : 0;

        const dataRows = [...bangKeChiTiet];
        const minRows = 14;
        while (dataRows.length < minRows) {
            dataRows.push({ isEmpty: true });
        }

        const rowsHtml = dataRows
            .map((r) => {
                if (r.isEmpty) {
                    return `
                        <tr>
                            <td>&nbsp;</td>
                            <td></td>
                            <td></td>
                            <td></td>
                            <td></td>
                            <td></td>
                            <td></td>
                            <td></td>
                            <td></td>
                            <td></td>
                            <td></td>
                            <td></td>
                            <td></td>
                            <td></td>
                            <td></td>
                        </tr>
                    `;
                }
                const trClass = r.isTongChuyen ? ' class="row-trip-sum"' : "";
                return `
                    <tr${trClass}>
                        <td class="txt-left">${r.noiGiao || ""}</td>
                        <td class="txt-center">${r.kho || ""}</td>
                        <td class="txt-right">${fmtInt(r.km)}</td>
                        <td class="txt-right">${fmtDec2(r.tieuThuLit)}</td>
                        <td class="txt-right">${fmtInt(r.donGiaDau)}</td>
                        <td class="txt-right">${fmtInt(r.thanhTienDau)}</td>
                        <td class="txt-right">${fmtInt(r.luongKm)}</td>
                        <td class="txt-right">${fmtInt(r.phiTinh)}</td>
                        <td class="txt-right">${fmtInt(r.epassPhaBen)}</td>
                        <td class="txt-right">${fmtInt(r.tongPhi)}</td>
                        <td class="txt-right">${fmtInt(r.trongTaiSon)}</td>
                        <td class="txt-right">${fmtInt(r.trongTaiTbvs)}</td>
                        <td class="txt-right">${fmtPct(r.pctTbvs)}</td>
                        <td class="txt-right">${fmtInt(r.phanBoTbvs)}</td>
                        <td class="txt-left">${r.chungTu || ""}</td>
                    </tr>
                `;
            })
            .join("");

        const ngayLapStr = `Cần Thơ, ngày ${String(ngayCuoiThang).padStart(2, "0")} tháng ${mm2} năm ${namNum}`;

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
                <title>Bảng Kê Phân Bổ Phí Xe Tháng ${mm2}/${namNum}</title>
                <style>
                    @page {
                        size: A4 landscape;
                        margin: 8mm 8mm 8mm 8mm;
                    }
                    body {
                        font-family: "Times New Roman", Times, serif;
                        font-size: 9.5px;
                        color: #000;
                        margin: 0;
                        padding: 0;
                    }
                    .company-header {
                        font-weight: bold;
                        font-size: 9.5px;
                        line-height: 1.25;
                        text-align: left;
                    }
                    .doc-title {
                        text-align: center;
                        font-weight: bold;
                        font-size: 13.5px;
                        margin: 4px 0 6px 0;
                        text-transform: uppercase;
                    }
                    .receiver-block {
                        font-size: 9.5px;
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
                        padding: 2px 3px;
                        font-size: 8.5px;
                        line-height: 1.15;
                        word-wrap: break-word;
                    }
                    th {
                        background-color: #bfbfbf !important;
                        -webkit-print-color-adjust: exact;
                        print-color-adjust: exact;
                        font-weight: bold;
                        text-align: center;
                    }
                    .row-trip-sum td {
                        background-color: #e5e7eb !important;
                        -webkit-print-color-adjust: exact;
                        print-color-adjust: exact;
                        font-weight: bold;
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
                        font-size: 9px;
                    }
                    .summary-tbvs td {
                        font-weight: bold;
                        text-align: right;
                        padding: 3px 4px;
                        font-size: 9px;
                    }
                    .footer-sign {
                        margin-top: 10px;
                        width: 100%;
                    }
                    .sign-date {
                        text-align: right;
                        font-style: italic;
                        font-size: 9.5px;
                        padding-right: 28px;
                        margin-bottom: 4px;
                    }
                    .sign-cols {
                        display: flex;
                        justify-content: space-around;
                        text-align: center;
                        font-weight: bold;
                        font-size: 9.5px;
                    }
                    @media print {
                        .no-print { display: none !important; }
                    }
                </style>
            </head>
            <body>
                <div class="no-print" style="background:#f1f5f9; padding:6px 10px; margin-bottom:8px; border-bottom:1px solid #cbd5e1; display:flex; justify-content:space-between; align-items:center; font-family:Arial,sans-serif;">
                    <span style="font-size:11.5px; color:#334155;">Bảng kê phân bổ phí xe tháng <b>${mm2}/${namNum}</b> (Tất cả phương tiện)</span>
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
                            <th rowspan="2" style="width: 17%;">NƠI GIAO</th>
                            <th rowspan="2" style="width: 4%;">KHO</th>
                            <th rowspan="2" style="width: 4%;">KM</th>
                            <th colspan="3" style="width: 17%;">PHÍ DẦU</th>
                            <th rowspan="2" style="width: 6.5%;">LƯƠNG KM</th>
                            <th rowspan="2" style="width: 6.5%;">PHÍ TỈNH</th>
                            <th rowspan="2" style="width: 7%;">EPASS<br>PHÀ, BẾN</th>
                            <th rowspan="2" style="width: 7.5%;">TỔNG PHÍ</th>
                            <th colspan="3" style="width: 13%;">TRỌNG TẢI</th>
                            <th rowspan="2" style="width: 7.5%;">PHÂN BỔ<br>TBVS</th>
                            <th rowspan="2" style="width: 10.5%;">CHỨNG TỪ</th>
                        </tr>
                        <tr>
                            <th style="width: 5.5%;">Tiêu thụ<br>(lít)</th>
                            <th style="width: 5.5%;">Đơn giá<br>(đ)</th>
                            <th style="width: 6%;">Thành tiền<br>(đ)</th>
                            <th style="width: 4.5%;">Sơn</th>
                            <th style="width: 4.5%;">TBVS</th>
                            <th style="width: 4%;">% TBVS</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${rowsHtml}
                        <tr class="row-total">
                            <td colspan="2" class="txt-center">TỔNG</td>
                            <td class="txt-right">${fmtInt(tongKm)}</td>
                            <td class="txt-right">${fmtDec2(tongLit)}</td>
                            <td class="txt-right"></td>
                            <td class="txt-right">${fmtInt(tongTienDau)}</td>
                            <td class="txt-right">${fmtInt(tongLuongKm)}</td>
                            <td class="txt-right">${fmtInt(tongPhiTinh)}</td>
                            <td class="txt-right">${fmtInt(tongEpassPhaBen)}</td>
                            <td class="txt-right">${fmtInt(tongPhi)}</td>
                            <td class="txt-right">${fmtInt(tongTaiSon)}</td>
                            <td class="txt-right">${fmtInt(tongTaiTbvs)}</td>
                            <td class="txt-right">${fmtPct(pctTbvsTong)}</td>
                            <td class="txt-right">${fmtInt(tongPhanBoTbvs)}</td>
                            <td></td>
                        </tr>
                    </tbody>
                </table>

                <div class="sub-section-title">TỔNG HỢP PHÂN BỔ CHI PHÍ TRONG THÁNG NGÀNH THIẾT BỊ VỆ SINH</div>
                <table class="summary-tbvs">
                    <thead>
                        <tr>
                            <th style="width: 20%;">PHÍ DẦU</th>
                            <th style="width: 20%;">LƯƠNG KM</th>
                            <th style="width: 20%;">PHÍ TỈNH</th>
                            <th style="width: 20%;">EPAS, PHÀ, BẾN</th>
                            <th style="width: 20%;">TỔNG</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td>${fmtInt(tongThang.tbvs.phiDau)}</td>
                            <td>${fmtInt(tongThang.tbvs.luongKm)}</td>
                            <td>${fmtInt(tongThang.tbvs.phiTinh)}</td>
                            <td>${fmtInt(tongThang.tbvs.epassPhaBen)}</td>
                            <td>${fmtInt(tongThang.tbvs.tongPhi)}</td>
                        </tr>
                    </tbody>
                </table>

                <div class="footer-sign">
                    <div class="sign-date">${ngayLapStr}</div>
                    <div class="sign-cols">
                        <div style="width: 33%;">PHÒNG KINH DOANH SƠN</div>
                        <div style="width: 33%;">PHÒNG KINH DOANH TBVS</div>
                        <div style="width: 33%;">Người lập bảng</div>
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
