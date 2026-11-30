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

export async function renderTabPhanBo({
    containerId = "noiDungTabPhanBo",
    dsDonVanChuyen = [],
    bienSoLoc = "",
    tuKhoaLoc = "",
    batBuocTaiLai = false
} = {}) {
    const container = document.getElementById(containerId);
    if (!container) return;

    container.innerHTML = `<div style="text-align:center; padding:20px; color:#0284c7; font-size:12.5px;"><i class="fa-solid fa-spinner fa-spin"></i> Đang tổng hợp lương km, nhiên liệu, ePass, bến cầu phà, phí tỉnh & phân bổ Sơn / TBVS...</div>`;

    try {
        const refData = await taiDuLieuPhuTroPhanBo(batBuocTaiLai);
        const keySearch = loaiBoDau(tuKhoaLoc);

        let donsHopLe = (dsDonVanChuyen || []).filter(laDonDaGiao);

        if (bienSoLoc) {
            donsHopLe = donsHopLe.filter((d) =>
                String(d.phuongTien || "").toLowerCase().includes(bienSoLoc.toLowerCase())
            );
        }

        if (keySearch) {
            donsHopLe = donsHopLe.filter((d) => {
                const hay = `${d.phuongTien || ""} ${d.taiXe || ""} ${d.giaoNhan || ""} ${d.doiTuong || ""} ${d.maPhieu || ""} ${d.vungTieuThu || ""}`;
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
            soDon: 0,
            kmChuyen: 0,
            tTai: 0,
            tTaiSon: 0,
            tTaiTbvs: 0,
            luongKm: 0,
            phiDau: 0,
            phiEpass: 0,
            phiBenCauPha: 0,
            phiTinh: 0,
            tongPhi: 0,
            son: { luongKm: 0, phiDau: 0, phiEpass: 0, phiBenCauPha: 0, phiTinh: 0, tongPhi: 0 },
            tbvs: { luongKm: 0, phiDau: 0, phiEpass: 0, phiBenCauPha: 0, phiTinh: 0, tongPhi: 0 }
        };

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
                refData.epassList
                    .filter((ep) => khopChuyenPhi(ep, trip.bienSo, trip.ngayStr, trip.soChuyen))
                    .reduce((sum, ep) => sum + (Number(ep.soTien) || 0), 0)
            );

            const phiBenCauPhaChuyen = Math.round(
                refData.benCauPhaList
                    .filter((bcp) => khopChuyenPhi(bcp, trip.bienSo, trip.ngayStr, trip.soChuyen))
                    .reduce((sum, bcp) => sum + (Number(bcp.soTien) || 0), 0)
            );

            const phiTinhChuyen = tinhPhiTinhChuyen(
                trip,
                dsChuyen,
                kmChuyen,
                noiO,
                dsTaiXe,
                dsGiaoNhan
            );

            const tongPhiChuyen =
                luongKmChuyen + phiDauChuyen + phiEpassChuyen + phiBenCauPhaChuyen + phiTinhChuyen;

            let tyLeSon = 0;
            let tyLeTbvs = 0;
            const tongTaiPhanBo = taiSon + taiTbvs;
            if (tongTaiPhanBo > 0) {
                tyLeSon = taiSon / tongTaiPhanBo;
                tyLeTbvs = taiTbvs / tongTaiPhanBo;
            } else if (tongTaiChuyen > 0) {
                tyLeSon = taiSon / tongTaiChuyen;
                tyLeTbvs = taiTbvs / tongTaiChuyen;
            }

            const phanBoSon = {
                tyLe: tyLeSon * 100,
                luongKm: Math.round(luongKmChuyen * tyLeSon),
                phiDau: Math.round(phiDauChuyen * tyLeSon),
                phiEpass: Math.round(phiEpassChuyen * tyLeSon),
                phiBenCauPha: Math.round(phiBenCauPhaChuyen * tyLeSon),
                phiTinh: Math.round(phiTinhChuyen * tyLeSon)
            };
            phanBoSon.tongPhi =
                phanBoSon.luongKm +
                phanBoSon.phiDau +
                phanBoSon.phiEpass +
                phanBoSon.phiBenCauPha +
                phanBoSon.phiTinh;

            const phanBoTbvs = {
                tyLe: tyLeTbvs * 100,
                luongKm: Math.max(0, luongKmChuyen - phanBoSon.luongKm),
                phiDau: Math.max(0, phiDauChuyen - phanBoSon.phiDau),
                phiEpass: Math.max(0, phiEpassChuyen - phanBoSon.phiEpass),
                phiBenCauPha: Math.max(0, phiBenCauPhaChuyen - phanBoSon.phiBenCauPha),
                phiTinh: Math.max(0, phiTinhChuyen - phanBoSon.phiTinh)
            };
            phanBoTbvs.tongPhi =
                phanBoTbvs.luongKm +
                phanBoTbvs.phiDau +
                phanBoTbvs.phiEpass +
                phanBoTbvs.phiBenCauPha +
                phanBoTbvs.phiTinh;

            tongThang.soDon += trip.dons.length;
            tongThang.kmChuyen += kmChuyen;
            tongThang.tTai += tongTaiChuyen;
            tongThang.tTaiSon += taiSon;
            tongThang.tTaiTbvs += taiTbvs;
            tongThang.luongKm += luongKmChuyen;
            tongThang.phiDau += phiDauChuyen;
            tongThang.phiEpass += phiEpassChuyen;
            tongThang.phiBenCauPha += phiBenCauPhaChuyen;
            tongThang.phiTinh += phiTinhChuyen;
            tongThang.tongPhi += tongPhiChuyen;

            tongThang.son.luongKm += phanBoSon.luongKm;
            tongThang.son.phiDau += phanBoSon.phiDau;
            tongThang.son.phiEpass += phanBoSon.phiEpass;
            tongThang.son.phiBenCauPha += phanBoSon.phiBenCauPha;
            tongThang.son.phiTinh += phanBoSon.phiTinh;
            tongThang.son.tongPhi += phanBoSon.tongPhi;

            tongThang.tbvs.luongKm += phanBoTbvs.luongKm;
            tongThang.tbvs.phiDau += phanBoTbvs.phiDau;
            tongThang.tbvs.phiEpass += phanBoTbvs.phiEpass;
            tongThang.tbvs.phiBenCauPha += phanBoTbvs.phiBenCauPha;
            tongThang.tbvs.phiTinh += phanBoTbvs.phiTinh;
            tongThang.tbvs.tongPhi += phanBoTbvs.tongPhi;

            return {
                ...trip,
                taiXeLabel,
                kmChuyen,
                noiO,
                isNoiO,
                tieuHaoLit,
                taiSon,
                taiTbvs,
                tongTaiChuyen,
                luongKmChuyen,
                phiDauChuyen,
                phiEpassChuyen,
                phiBenCauPhaChuyen,
                phiTinhChuyen,
                tongPhiChuyen,
                phanBoSon,
                phanBoTbvs
            };
        });

        const fmtVnd = (n) => `${Math.round(Number(n) || 0).toLocaleString("vi-VN")}đ`;
        const fmtNum = (n, dec = 0) =>
            (Number(n) || 0).toLocaleString("vi-VN", {
                minimumFractionDigits: dec,
                maximumFractionDigits: dec
            });

        const tripCardsHtml =
            rows.length === 0
                ? `<div style="text-align:center; padding:24px; color:#94a3b8; font-size:12.5px;">Không có chuyến xe tải nào khớp bộ lọc để phân bổ.</div>`
                : rows
                      .map(
                          (r) => `
                    <div style="background:#fff; border:1px solid #cbd5e1; border-radius:7px; padding:8px 10px; margin-bottom:8px; box-sizing:border-box;">
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; background:#f8fafc; padding:5px 8px; border-radius:5px; margin-bottom:6px;">
                            <div style="font-size:11.5px; color:#0f172a;">
                                <strong>📅 ${r.ngayStr}</strong> — <strong style="color:#0284c7;">${r.bienSo} Chuyến ${r.soChuyen}</strong> | TX: <strong>${r.taiXeLabel}</strong>
                                <span style="font-size:10px; color:#475569;">(${r.dons.length} đơn • ${fmtNum(r.kmChuyen, 1)}km • ${r.isNoiO ? `Nội ô ≤${r.noiO}` : `Ngoại ô >${r.noiO}`})</span>
                            </div>
                            <div style="font-size:11.5px; font-weight:700; color:#dc2626;">
                                Tổng phí: ${fmtVnd(r.tongPhiChuyen)}
                            </div>
                        </div>

                        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(115px, 1fr)); gap:5px; font-size:10.5px; margin-bottom:6px;">
                            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:4px; padding:4px 6px;">
                                <div style="color:#64748b; font-size:9.5px;">Lương km</div>
                                <strong>${fmtVnd(r.luongKmChuyen)}</strong>
                            </div>
                            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:4px; padding:4px 6px;">
                                <div style="color:#64748b; font-size:9.5px;">Phí dầu (${fmtNum(r.tieuHaoLit, 1)}L)</div>
                                <strong>${fmtVnd(r.phiDauChuyen)}</strong>
                            </div>
                            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:4px; padding:4px 6px;">
                                <div style="color:#64748b; font-size:9.5px;">Phí ePass</div>
                                <strong>${fmtVnd(r.phiEpassChuyen)}</strong>
                            </div>
                            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:4px; padding:4px 6px;">
                                <div style="color:#64748b; font-size:9.5px;">Phí bến/cầu/phà</div>
                                <strong>${fmtVnd(r.phiBenCauPhaChuyen)}</strong>
                            </div>
                            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:4px; padding:4px 6px;">
                                <div style="color:#64748b; font-size:9.5px;">Phí tỉnh</div>
                                <strong>${fmtVnd(r.phiTinhChuyen)}</strong>
                            </div>
                        </div>

                        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:6px; font-size:10.5px;">
                            <div style="background:#eff6ff; border:1px solid #bfdbfe; border-radius:5px; padding:5px 8px;">
                                <div style="display:flex; justify-content:space-between; font-weight:700; color:#1d4ed8; margin-bottom:2px;">
                                    <span>🎨 Sơn (Kho 41): ${fmtNum(r.taiSon)}kg (${r.phanBoSon.tyLe.toFixed(1)}%)</span>
                                    <span>${fmtVnd(r.phanBoSon.tongPhi)}</span>
                                </div>
                                <div style="font-size:9.5px; color:#334155;">
                                    Lương: ${fmtVnd(r.phanBoSon.luongKm)} • Dầu: ${fmtVnd(r.phanBoSon.phiDau)} • ePass: ${fmtVnd(r.phanBoSon.phiEpass)} • Bến/Phà: ${fmtVnd(r.phanBoSon.phiBenCauPha)} • Tỉnh: ${fmtVnd(r.phanBoSon.phiTinh)}
                                </div>
                            </div>
                            <div style="background:#faf5ff; border:1px solid #e9d5ff; border-radius:5px; padding:5px 8px;">
                                <div style="display:flex; justify-content:space-between; font-weight:700; color:#7e22ce; margin-bottom:2px;">
                                    <span>🚿 TBVS (Kho 61/69): ${fmtNum(r.taiTbvs)}kg (${r.phanBoTbvs.tyLe.toFixed(1)}%)</span>
                                    <span>${fmtVnd(r.phanBoTbvs.tongPhi)}</span>
                                </div>
                                <div style="font-size:9.5px; color:#334155;">
                                    Lương: ${fmtVnd(r.phanBoTbvs.luongKm)} • Dầu: ${fmtVnd(r.phanBoTbvs.phiDau)} • ePass: ${fmtVnd(r.phanBoTbvs.phiEpass)} • Bến/Phà: ${fmtVnd(r.phanBoTbvs.phiBenCauPha)} • Tỉnh: ${fmtVnd(r.phanBoTbvs.phiTinh)}
                                </div>
                            </div>
                        </div>
                    </div>
                `
                      )
                      .join("");

        container.innerHTML = `
            <div style="background:#fff; border:1px solid #cbd5e1; border-radius:8px; padding:10px; margin-bottom:12px; box-sizing:border-box;">
                <div style="background:#0f172a; color:#fff; padding:8px 12px; border-radius:6px; font-weight:700; font-size:12px; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                    <span>📊 TỔNG HỢP TÌNH HÌNH VẬN CHUYỂN & PHÂN BỔ CHI PHÍ TRONG THÁNG</span>
                    <span style="font-size:11px; color:#38bdf8;">${tongThang.soChuyen} chuyến • ${tongThang.soDon} đơn • ${fmtNum(tongThang.kmChuyen, 1)}km • ${fmtNum(tongThang.tTai)}kg</span>
                </div>

                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(130px, 1fr)); gap:6px; margin-bottom:10px; font-size:11px;">
                    <div style="background:#f1f5f9; border-radius:6px; padding:7px 8px;">
                        <div style="color:#64748b; font-size:10px;">Tổng Lương km</div>
                        <div style="font-weight:700; color:#0f172a;">${fmtVnd(tongThang.luongKm)}</div>
                    </div>
                    <div style="background:#f1f5f9; border-radius:6px; padding:7px 8px;">
                        <div style="color:#64748b; font-size:10px;">Tổng Phí dầu</div>
                        <div style="font-weight:700; color:#0284c7;">${fmtVnd(tongThang.phiDau)}</div>
                    </div>
                    <div style="background:#f1f5f9; border-radius:6px; padding:7px 8px;">
                        <div style="color:#64748b; font-size:10px;">Tổng Phí ePass</div>
                        <div style="font-weight:700; color:#0d9488;">${fmtVnd(tongThang.phiEpass)}</div>
                    </div>
                    <div style="background:#f1f5f9; border-radius:6px; padding:7px 8px;">
                        <div style="color:#64748b; font-size:10px;">Tổng Phí bến/cầu/phà</div>
                        <div style="font-weight:700; color:#d97706;">${fmtVnd(tongThang.phiBenCauPha)}</div>
                    </div>
                    <div style="background:#f1f5f9; border-radius:6px; padding:7px 8px;">
                        <div style="color:#64748b; font-size:10px;">Tổng Phí tỉnh</div>
                        <div style="font-weight:700; color:#7c3aed;">${fmtVnd(tongThang.phiTinh)}</div>
                    </div>
                    <div style="background:#fef2f2; border:1px solid #fecaca; border-radius:6px; padding:7px 8px;">
                        <div style="color:#991b1b; font-size:10px;">Tổng Phí vận chuyển</div>
                        <div style="font-weight:700; color:#dc2626;">${fmtVnd(tongThang.tongPhi)}</div>
                    </div>
                </div>

                <div style="overflow-x:auto; margin-bottom:12px;">
                    <table style="width:100%; border-collapse:collapse; font-size:11px; min-width:680px;">
                        <thead>
                            <tr style="background:#e2e8f0; color:#0f172a; text-align:right;">
                                <th style="padding:6px 8px; border:1px solid #cbd5e1; text-align:left;">Ngành phân bổ</th>
                                <th style="padding:6px 8px; border:1px solid #cbd5e1;">Trọng tải (tTai)</th>
                                <th style="padding:6px 8px; border:1px solid #cbd5e1;">Lương km</th>
                                <th style="padding:6px 8px; border:1px solid #cbd5e1;">Phí dầu</th>
                                <th style="padding:6px 8px; border:1px solid #cbd5e1;">Phí ePass</th>
                                <th style="padding:6px 8px; border:1px solid #cbd5e1;">Phí bến/cầu/phà</th>
                                <th style="padding:6px 8px; border:1px solid #cbd5e1;">Phí tỉnh</th>
                                <th style="padding:6px 8px; border:1px solid #cbd5e1;">Tổng phân bổ</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr style="background:#eff6ff; text-align:right;">
                                <td style="padding:6px 8px; border:1px solid #cbd5e1; text-align:left; font-weight:700; color:#1d4ed8;">Sơn (Kho 41)</td>
                                <td style="padding:6px 8px; border:1px solid #cbd5e1; font-weight:600;">${fmtNum(tongThang.tTaiSon)} kg</td>
                                <td style="padding:6px 8px; border:1px solid #cbd5e1;">${fmtVnd(tongThang.son.luongKm)}</td>
                                <td style="padding:6px 8px; border:1px solid #cbd5e1;">${fmtVnd(tongThang.son.phiDau)}</td>
                                <td style="padding:6px 8px; border:1px solid #cbd5e1;">${fmtVnd(tongThang.son.phiEpass)}</td>
                                <td style="padding:6px 8px; border:1px solid #cbd5e1;">${fmtVnd(tongThang.son.phiBenCauPha)}</td>
                                <td style="padding:6px 8px; border:1px solid #cbd5e1;">${fmtVnd(tongThang.son.phiTinh)}</td>
                                <td style="padding:6px 8px; border:1px solid #cbd5e1; font-weight:700; color:#1d4ed8;">${fmtVnd(tongThang.son.tongPhi)}</td>
                            </tr>
                            <tr style="background:#faf5ff; text-align:right;">
                                <td style="padding:6px 8px; border:1px solid #cbd5e1; text-align:left; font-weight:700; color:#7e22ce;">TBVS (Kho 61 & 69)</td>
                                <td style="padding:6px 8px; border:1px solid #cbd5e1; font-weight:600;">${fmtNum(tongThang.tTaiTbvs)} kg</td>
                                <td style="padding:6px 8px; border:1px solid #cbd5e1;">${fmtVnd(tongThang.tbvs.luongKm)}</td>
                                <td style="padding:6px 8px; border:1px solid #cbd5e1;">${fmtVnd(tongThang.tbvs.phiDau)}</td>
                                <td style="padding:6px 8px; border:1px solid #cbd5e1;">${fmtVnd(tongThang.tbvs.phiEpass)}</td>
                                <td style="padding:6px 8px; border:1px solid #cbd5e1;">${fmtVnd(tongThang.tbvs.phiBenCauPha)}</td>
                                <td style="padding:6px 8px; border:1px solid #cbd5e1;">${fmtVnd(tongThang.tbvs.phiTinh)}</td>
                                <td style="padding:6px 8px; border:1px solid #cbd5e1; font-weight:700; color:#7e22ce;">${fmtVnd(tongThang.tbvs.tongPhi)}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>

                <div style="font-size:11.5px; font-weight:700; color:#334155; margin-bottom:6px;">Chi tiết từng chuyến & phân bổ theo tỷ lệ trọng tải (tTai):</div>
                ${tripCardsHtml}
            </div>
        `;
    } catch (err) {
        console.error("Lỗi renderTabPhanBo:", err);
        container.innerHTML = `<div style="text-align:center; padding:20px; color:#dc2626; font-size:12.5px;">Lỗi tổng hợp tab PHÂN BỔ: ${err.message}</div>`;
    }
}

window.renderTabPhanBo = renderTabPhanBo;
window.taiDuLieuPhuTroPhanBo = taiDuLieuPhuTroPhanBo;
