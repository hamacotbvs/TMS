const { google } = require('googleapis');
const admin = require('firebase-admin');
const XLSX = require('xlsx');

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);

// 🔗 Link ID các file gốc của bạn
const ID_TONKHO = {
  "41": "1ZS9K4lSPHMzBR4ifgSpiGx_RbYbDJ8tb",
  "61": "1ONnLc9N7IxZOvbs4udNjEH_JZxYOATLB",
  "69": "1lvbNAvxQ-jXMEIwZ-w3GOdsbcd5-TCIf"
};
const ID_TUYENDUONG = "1JEgcPzZUSDj5MmLqifbOD6cBhJ7ggsHR";
const ID_SANPHAM = {
  "61": "1HSZMW142a1SeIUhaF8gTCFPGVipwDUPV",
  "69": "1CutRhZzBvh24zUsGPvkXWXQT3_ufUPmW"
};
const ID_YCGH = "152fW_bkRwUki4Gpz5qQ3_kaHruOnfbAb";

// 🌟 DANH SÁCH ID 12 FILE V-TRACKING THEO THÁNG NĂM 2026
const ID_VTRACKING_MONTHS = {
  1: "1sqIs2aBJom_u-Oj0IB1Z2LI2f9heToHP",
  2: "1Yv144AWuT9iU-EwptWrrfk_79yKrvRB6",
  3: "1EfCBdpAGaJjKnXnSjH5aBz7lJvysu9RW",
  4: "1CElJxYpy7hQImjBrfJMEYX9Lm39iITjO",
  5: "1GRo0ru9i2mR0djDY7A3XckwRx8TTBXoK",
  6: "1q0vTb0HNC-ldAZg_1Uzr6KJkD0Xy7FIx",
  7: "1QT2oxfIu4cLCTgpwAHKhQsIyq4KqB0yC",
  8: "1a2z7w_DLsf9f24XYAsf2SJjzo413d8iM",
  9: "1nUMJB8FVCN1ObRmW6Gf8aERnmfogs2fd",
  10: "1L6yuunc1I-v1H-BWSLbQP8TjTyCXNyUq",
  11: "1t7KgNwHwQuK0terHjSVwrC722ObYsnj8",
  12: "1pgJsXILGp20zFZ-ddoIbPH23ghT2DYmh"
};

// Tọa độ Kho 55 Tầm Vu để tính chuyến Vtracking (bán kính 200m)
const KHO_55_LAT = 10.007685;
const KHO_55_LON = 105.763084;
const KHO_55_RADIUS_M = 200;

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
    projectId: serviceAccount.project_id
  });
}
const db = admin.firestore();

function getDriveClient() {
  const auth = new google.auth.JWT(
    serviceAccount.client_email,
    null,
    serviceAccount.private_key,
    ['https://www.googleapis.com/auth/drive.readonly']
  );
  return google.drive({ version: 'v3', auth });
}

async function downloadFileBuffer(drive, fileId) {
  return await drive.files
    .get({ fileId, alt: 'media' }, { responseType: 'arraybuffer' })
    .then((res) => Buffer.from(res.data));
}

// 📡 HÀM ĐỊNH DẠNG NGÀY GIỜ CHUẨN ĐẸP (DD/MM/YYYY HH:mm:ss)
function formatExcelDate(cellValue) {
  if (cellValue === undefined || cellValue === null || cellValue === "") return "";
  const pad = (n) => String(n).padStart(2, '0');
  if (cellValue instanceof Date) {
    const d = cellValue;
    const dateStr = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
    const timeStr = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    return timeStr === "00:00:00" ? dateStr : `${dateStr} ${timeStr}`;
  }
  const strVal = cellValue.toString().trim();
  if (strVal.includes('/') || strVal.includes('-')) return strVal;
  if (!isNaN(strVal) && !isNaN(parseFloat(strVal))) {
    const numVal = parseFloat(strVal);
    if (numVal > 30000) {
      try {
        const dateObj = XLSX.SSF.parse_date_code(numVal);
        const y = dateObj.y;
        const m = pad(dateObj.m);
        const d = pad(dateObj.d);
        const hh = pad(dateObj.H);
        const mm = pad(dateObj.M);
        const ss = pad(dateObj.S);
        const dateStr = `${d}/${m}/${y}`;
        if (dateObj.H === 0 && dateObj.M === 0 && dateObj.S === 0) return dateStr;
        return `${dateStr} ${hh}:${mm}:${ss}`;
      } catch (e) {
        return strVal;
      }
    }
  }
  return strVal;
}

// 🧭 HỖ TRỢ ĐỌC EXCEL THEO TÊN CỘT
function chuanHoaTenCot(str) {
  return String(str || "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function timDongHeaderVaMapCot(jsonData, keywords = [], maxScan = 25) {
  let headerRowIdx = -1;
  for (let i = 0; i < Math.min(maxScan, jsonData.length); i++) {
    const row = jsonData[i] || [];
    const joined = row.map(chuanHoaTenCot).join(" | ");
    if (keywords.some((k) => joined.includes(chuanHoaTenCot(k)))) {
      headerRowIdx = i;
      break;
    }
  }

  const colMap = {};
  if (headerRowIdx >= 0) {
    const headerRow = jsonData[headerRowIdx] || [];
    headerRow.forEach((cell, idx) => {
      const key = chuanHoaTenCot(cell);
      if (!key) return;
      if (!colMap[key]) colMap[key] = [];
      colMap[key].push(idx);
    });
  }

  return { headerRowIdx, colMap };
}

function layGiaTriTheoTenCot(row, colMap, names, occurrence = 0) {
  const nameList = Array.isArray(names) ? names : [names];
  for (const name of nameList) {
    const key = chuanHoaTenCot(name);
    const indices = colMap[key];
    if (indices && indices.length > occurrence) {
      const val = row[indices[occurrence]];
      if (val !== undefined && val !== null && String(val).trim() !== "") {
        return val;
      }
    }
  }
  return "";
}

// HÀM ĐỌC FILE SẢN PHẨM
function parseCatalogToMap(buffer) {
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const jsonData = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
  const catalogMap = {};

  for (let i = 1; i < jsonData.length; i++) {
    const row = jsonData[i];
    if (!row || row.length === 0) continue;
    const maCTKT = row[0] ? row[0].toString().trim() : "";
    if (!maCTKT) continue;

    catalogMap[maCTKT] = {
      sanPham: row[5] ? row[5].toString().trim() : "",
      phanLoai: row[6] ? row[6].toString().trim() : "",
      maCatalo: row[10] ? row[10].toString().trim() : "",
      tenCatalo: row[11] ? row[11].toString().trim() : ""
    };
  }
  return catalogMap;
}

// 1. XỬ LÝ ĐỌC FILE TỒN KHO (TRA CỨU CHÉO)
function parseInventoryToMap(buffer, khoName, catalogMap = null) {
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const jsonData = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
  const dataMap = {};

  let startRowIndex = 9;
  for (let i = 0; i < Math.min(20, jsonData.length); i++) {
    const rowStr = JSON.stringify(jsonData[i]);
    if (rowStr.includes("Mã hàng") || rowStr.includes("Tên hàng")) {
      startRowIndex = i + 1;
      break;
    }
  }

  for (let i = startRowIndex; i < jsonData.length; i++) {
    const row = jsonData[i];
    if (!row || row.length < 3) continue;
    const tenHang = row[2] ? row[2].toString().trim() : "";
    if (!tenHang || tenHang === "" || tenHang === "Tên hàng") continue;
    const maHang = row[1] ? row[1].toString().trim() : "";
    if (!maHang || maHang === "" || maHang === "Mã hàng" || maHang.includes("CÔNG TY")) continue;
    const nsxTxt = formatExcelDate(row[3]);
    let thang = "";
    let nam = "";
    if (nsxTxt && nsxTxt.includes("/")) {
      const parts = nsxTxt.split("/");
      if (parts[1]) thang = `Tháng ${parseInt(parts[1])}`;
      if (parts[2]) nam = parts[2].split(" ")[0];
    } else if (nsxTxt && nsxTxt.includes("-")) {
      const parts = nsxTxt.split("-");
      if (parts[1]) thang = `Tháng ${parseInt(parts[1])}`;
      if (parts[0] && parts[0].length === 4) nam = parts[0];
    }

    let boSung_maCatalo = "";
    let boSung_tenCatalo = "";
    let boSung_sanPham = "";
    let boSung_phanLoai = "";

    if (catalogMap && catalogMap[maHang]) {
      boSung_maCatalo = catalogMap[maHang].maCatalo;
      boSung_tenCatalo = catalogMap[maHang].tenCatalo;
      boSung_sanPham = catalogMap[maHang].sanPham;
      boSung_phanLoai = catalogMap[maHang].phanLoai;
    }

    dataMap[tenHang] = {
      category: row[0] ? row[0].toString().trim() : "",
      maHang: maHang,
      tenHang: tenHang,
      nsx: nsxTxt,
      thang: thang,
      nam: nam,
      dauKy_sl: parseFloat(row[4]) || 0,
      dauKy_tl: parseFloat(row[5]) || 0,
      nhap_sl: parseFloat(row[6]) || 0,
      nhap_tl: parseFloat(row[7]) || 0,
      xuat_sl: parseFloat(row[8]) || 0,
      xuat_tl: parseFloat(row[9]) || 0,
      cuoiKy_sl: parseFloat(row[10]) || 0,
      cuoiKy_tl: parseFloat(row[11]) || 0,
      maCatalo: boSung_maCatalo,
      tenCatalo: boSung_tenCatalo,
      sanPham: boSung_sanPham,
      phanLoai: boSung_phanLoai
    };
  }
  return dataMap;
}

// HÀM ĐỌC FILE YCGH (THEO TÊN CỘT)
function parseYcghToMap(buffer) {
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const jsonData = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
  const { headerRowIdx, colMap } = timDongHeaderVaMapCot(jsonData, [
    "mã phiếu",
    "vùng tiêu thụ",
    "nvbh"
  ]);

  const startRow = headerRowIdx >= 0 ? headerRowIdx + 1 : 1;
  const ycghMap = {};

  for (let i = startRow; i < jsonData.length; i++) {
    const row = jsonData[i];
    if (!row || row.length === 0) continue;
    const maPhieu = String(layGiaTriTheoTenCot(row, colMap, ["Mã Phiếu", "Mã phiếu"]) || "").trim();
    if (!maPhieu) continue;

    ycghMap[maPhieu] = {
      congNo: String(layGiaTriTheoTenCot(row, colMap, ["Công nợ"]) || "").trim(),
      hanMuc: String(layGiaTriTheoTenCot(row, colMap, ["Hạn mức"]) || "").trim(),
      timeNo: String(layGiaTriTheoTenCot(row, colMap, ["Hạn nợ"]) || "").trim(),
      nvbh: String(layGiaTriTheoTenCot(row, colMap, ["NVBH"]) || "").trim(),
      vungTieuThu: String(layGiaTriTheoTenCot(row, colMap, ["Vùng tiêu thụ"]) || "").trim(),
      vanDe: String(layGiaTriTheoTenCot(row, colMap, ["Trạng thái", "Lý do"]) || "").trim()
    };
  }
  return ycghMap;
}

// 2. XỬ LÝ ĐỌC FILE TUYẾN ĐƯỜNG (THEO TÊN CỘT + TRA CỨU CHÉO YCGH)
function parseRoutesToMap(buffer, ycghMap = {}) {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const jsonData = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
  const { headerRowIdx, colMap } = timDongHeaderVaMapCot(jsonData, [
    "mã phiếu",
    "đối tượng",
    "kho xuất"
  ]);

  const startRow = headerRowIdx >= 0 ? headerRowIdx + 1 : 8;
  const routeMap = {};

  console.log(`📊 [Tuyến Đường] Tổng số dòng đọc được trong file: ${jsonData.length} (Header row: ${headerRowIdx})`);

  const getTxt = (row, names, occ = 0) => {
    const v = layGiaTriTheoTenCot(row, colMap, names, occ);
    return v !== undefined && v !== null ? v.toString().trim() : "";
  };
  const getDate = (row, names, occ = 0) => {
    const v = layGiaTriTheoTenCot(row, colMap, names, occ);
    return v !== undefined && v !== null ? formatExcelDate(v) : "";
  };
  const getNum = (row, names, occ = 0) => {
    const v = layGiaTriTheoTenCot(row, colMap, names, occ);
    return v !== undefined && v !== null ? (parseFloat(v) || 0) : 0;
  };

  for (let i = startRow; i < jsonData.length; i++) {
    const row = jsonData[i];
    if (!row || row.length < 5) continue;
    const khoXuatVal = getTxt(row, ["Kho xuất"]);
    if (khoXuatVal !== "41" && khoXuatVal !== "61" && khoXuatVal !== "69") continue;
    const maPhieu = getTxt(row, ["Mã Phiếu", "Mã phiếu"]);
    if (!maPhieu || maPhieu === "Mã Phiếu" || maPhieu.includes("CÔNG TY")) continue;

    const latDinhVi = getTxt(row, ["Lat"], 0);
    const lonDinhVi = getTxt(row, ["Long"], 0);
    const dinhVi = latDinhVi && lonDinhVi ? `${latDinhVi},${lonDinhVi}` : "";

    const latCheckIn = getTxt(row, ["Lat"], 1);
    const lonCheckIn = getTxt(row, ["Long"], 1);
    const checkIn = latCheckIn && lonCheckIn ? `${latCheckIn},${lonCheckIn}` : "";

    const saiLechKm = getNum(row, ["Sai lệch km", "Sai lệch (km)"]);
    const theoDoi = saiLechKm > 0.5 ? "Cần kiểm tra" : "";

    const ngayXuatKhoTxt = getDate(row, ["Ngày xuất kho"]);
    const batDauGiaoTxt = getDate(row, ["Bắt đầu giao hàng"]);
    const ketThucGiaoTxt = getDate(row, ["Kết thúc giao hàng"]);
    const ngayXuLyTxt = getDate(row, ["Ngày xử lý"]);

    const ngayChinh = ngayXuatKhoTxt || batDauGiaoTxt || ketThucGiaoTxt || ngayXuLyTxt;
    const rawNgayThangNam = batDauGiaoTxt || ketThucGiaoTxt || ngayXuatKhoTxt || ngayXuLyTxt;
    const ngayThangNam = rawNgayThangNam ? rawNgayThangNam.split(" ")[0] : "";

    let thang = "";
    let nam = "";
    if (ngayChinh && ngayChinh.includes("/")) {
      const parts = ngayChinh.split("/");
      if (parts[1]) thang = parseInt(parts[1], 10);
      if (parts[2]) nam = parseInt(parts[2].split(" ")[0], 10);
    } else if (ngayChinh && ngayChinh.includes("-")) {
      const parts = ngayChinh.split("-");
      if (parts[1]) thang = parseInt(parts[1], 10);
      if (parts[0] && parts[0].length === 4) nam = parseInt(parts[0], 10);
    }

    let nganh = "";
    if (khoXuatVal === "41") nganh = "Sơn";
    else if (khoXuatVal === "61" || khoXuatVal === "69") nganh = "TBVS";

    const vungTieuThu = ycghMap[maPhieu]?.vungTieuThu || "";

    routeMap[maPhieu] = {
      phuongXa: getTxt(row, ["Phường/Xã"]),
      khoXuat: khoXuatVal,
      tuyenDuong: getTxt(row, ["Tuyến đường"]),
      maPhieu,
      doiTuong: getTxt(row, ["Đối tượng"]),
      ngayDatHang: getDate(row, ["Ngày đặt hàng"]),
      ngayXuLy: ngayXuLyTxt,
      ngayDuyet: getDate(row, ["Ngày duyệt"]),
      ngayDuKien: getDate(row, ["Ngày dự kiến"]),
      duyet: getTxt(row, ["Duyệt"]),
      status: getTxt(row, ["Status"]),
      botTretKg: getNum(row, ["Bột trét(kg)", "Bột trét (kg)"]),
      sonTbvsKg: getNum(row, ["Sơn/TBVS(kg)", "Sơn/TBVS (kg)"]),
      tTai: getNum(row, ["T.Tải"]),
      thanhTien: getNum(row, ["Thành Tiền", "Thành tiền"]),
      noiGiao: getTxt(row, ["Nơi giao"]),
      ghiChu: getTxt(row, ["Ghi chú"]),
      kmDuKIen: getNum(row, ["Km dự kiến"]),
      htGiaoNhan: getTxt(row, ["HT Giao nhận"]),
      ngayGiao: getDate(row, ["Ngày giao"]),
      phuongTien: getTxt(row, ["Phương tiện"]),
      taiXe: getTxt(row, ["Tài xế"]),
      chuyen: getNum(row, ["Chuyến"]),
      giaoNhan: getTxt(row, ["Giao nhận"]),
      pxk: getTxt(row, ["PXK"]),
      dinhVi,
      ngayxuatKho: ngayChinh,
      thoiGianLamViec: getTxt(row, ["Thời gian làm việc"]),
      thanhPho: getTxt(row, ["Thành phố"]),
      batDauGiaoHang: batDauGiaoTxt,
      ketThucGiaoHang: ketThucGiaoTxt,
      kmBatDauGiaoHang: getNum(row, ["Km bắt đầu giao hàng"]),
      kmKetThucGiaoHang: getNum(row, ["Km kết thúc giao hàng"]),
      checkIn,
      saiLechKm,
      theoDoi,
      thang,
      nam,
      nganh,
      vungTieuThu,
      ngayThangNam,
      chuyenVtracking: null,
      kmChuyenDiVtracking: 0,
      kmChuyenVeVtracking: 0,
      kmChuyenVtracking: 0,
      thoiGianDau: "00:00:00",
      thoiGianDi: "",
      kmKhachVtracking: 0,
      kmChuyenDi: 0,
      kmChuyenVe: 0,
      kmChuyen: 0,
      kmKhach: 0,
      dauTieuThu: 0,
      dauDonGia: 0,
      dauThanhTien: 0,
      luongKm: 0,
      phiTinh: 0,
      BOT: 0,
      luongSanLuong: 0,
      tongPhiVC: 0,
      phanBoSon: 0,
      phanBoTBVS: 0
    };
  }
  return routeMap;
}

// 🛠️ HÀM TẢI DỮ LIỆU ĐIỀU CHỈNH TỪ FIRESTORE (TUYENDUONG-DIEUCHINH)
async function fetchTuyenDuongDieuChinh() {
  const snapshot = await db.collection('TUYENDUONG-DIEUCHINH').get();
  const adjustMap = {};
  snapshot.forEach((doc) => {
    const raw = doc.data() || {};
    const cleaned = {};
    Object.entries(raw).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") {
        cleaned[k] = v;
      }
    });
    adjustMap[doc.id] = cleaned;
    const mp = cleaned.maPhieu ? String(cleaned.maPhieu).trim() : "";
    if (mp && !adjustMap[mp]) {
      adjustMap[mp] = cleaned;
    }
  });
  return adjustMap;
}

// 📌 HÀM TÍNH KHOẢNG CÁCH HAVERSINE (MET)
function getDistanceFromLatLonInMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// 📌 HÀM KIỂM TRA TỌA ĐỘ CÓ THUỘC KHO 55 KHÔNG (<= 200m)
function isCoordNearKho55(coordStr) {
  if (!coordStr || !coordStr.includes(",")) return false;
  const parts = coordStr.split(",");
  const lat = parseFloat(parts[0]);
  const lon = parseFloat(parts[1]);
  if (isNaN(lat) || isNaN(lon)) return false;
  return getDistanceFromLatLonInMeters(lat, lon, KHO_55_LAT, KHO_55_LON) <= KHO_55_RADIUS_M;
}

// 📌 HÀM TÍNH THỜI GIAN ĐẬU
function calculateParkingTime(endTimeCurr, startTimeNext) {
  if (!endTimeCurr || !startTimeNext) return "00:00:00";
  try {
    const t1 = new Date(`1970-01-01T${endTimeCurr}Z`).getTime();
    const t2 = new Date(`1970-01-01T${startTimeNext}Z`).getTime();
    let diffSec = Math.floor((t2 - t1) / 1000);
    if (diffSec < 0) diffSec = 0;

    const pad = (n) => String(n).padStart(2, '0');
    const hours = Math.floor(diffSec / 3600);
    const minutes = Math.floor((diffSec % 3600) / 60);
    const seconds = diffSec % 60;

    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  } catch (e) {
    return "00:00:00";
  }
}

// 3. XỬ LÝ ĐỌC VÀ CHUẨN HÓA FILE V-TRACKING
function parseVTrackingToMap(buffer, monthNum) {
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const jsonData = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });

  let headerRowIdx = 0;
  for (let i = 0; i < Math.min(15, jsonData.length); i++) {
    const rowStr = JSON.stringify(jsonData[i]);
    if (rowStr.includes("Biển số") || rowStr.includes("Lái xe") || rowStr.includes("Thời gian bắt đầu")) {
      headerRowIdx = i;
      break;
    }
  }

  const getTxt = (row, idx) => (row[idx] !== undefined && row[idx] !== null) ? row[idx].toString().trim() : "";
  const getNum = (row, idx) => (row[idx] !== undefined && row[idx] !== null) ? (parseFloat(row[idx]) || 0) : 0;

  let rawRows = [];

  for (let i = headerRowIdx + 1; i < jsonData.length; i++) {
    const row = jsonData[i];
    if (!row || row.length < 5) continue;

    const ngayRaw = getTxt(row, 1);
    const bienSo = getTxt(row, 2);
    const laiXe = getTxt(row, 3);
    const thoiGianBatDau = getTxt(row, 4);
    const thoiGianKetThuc = getTxt(row, 5);
    const thoiGianDi = getTxt(row, 6);
    const diaDiemBatDau = getTxt(row, 7);
    const toaDoBatDau = getTxt(row, 8);
    const diaDiemKetThuc = getTxt(row, 9);
    const toaDoKetThuc = getTxt(row, 10);
    const quangDuong = getNum(row, 11);

    if (quangDuong <= 0 || !bienSo || !ngayRaw) continue;

    const isStartNearKho55 = isCoordNearKho55(toaDoBatDau);
    const isEndNearKho55 = isCoordNearKho55(toaDoKetThuc);
    if (isStartNearKho55 && isEndNearKho55 && quangDuong < 0.6) {
      continue;
    }

    let parts = ngayRaw.includes('/') ? ngayRaw.split('/') : ngayRaw.split('-');
    let d = parts[0] ? parts[0].padStart(2, '0') : "01";
    let m = parts[1] ? parts[1].padStart(2, '0') : String(monthNum).padStart(2, '0');
    let y = parts[2] ? parts[2].split(" ")[0] : "2026";
    const ngayChuan = `${d}/${m}/${y}`;
    const yyyy_mm_dd = `${y}-${m}-${d}`;

    const timeForId = thoiGianBatDau ? thoiGianBatDau : "00:00:00";
    const idRecord = `${bienSo}-${yyyy_mm_dd}-${timeForId}`.replace(/[.#$\[\]\s]/g, "_");

    const tgBatDauFull = thoiGianBatDau ? `${ngayChuan} ${thoiGianBatDau}` : "";
    const tgKetThucFull = thoiGianKetThuc ? `${ngayChuan} ${thoiGianKetThuc}` : "";

    rawRows.push({
      id: idRecord,
      ngay: ngayRaw,
      ngayChuan: ngayChuan,
      bienSo: bienSo,
      laiXe: laiXe,
      thoiGianBatDau: tgBatDauFull,
      thoiGianKetThuc: tgKetThucFull,
      thoiGianDi: thoiGianDi,
      thoiGianBatDauOnly: thoiGianBatDau,
      thoiGianKetThucOnly: thoiGianKetThuc,
      diaDiemBatDau: diaDiemBatDau,
      toaDoBatDau: toaDoBatDau,
      diaDiemKetThuc: diaDiemKetThuc,
      toaDoKetThuc: toaDoKetThuc,
      quangDuong: quangDuong,
      thang: monthNum,
      nam: y,
      khachHang: "",
      kmKhachVtracking: 0,
      thoiGianDau: "00:00:00"
    });
  }

  const groupedByVehicleAndDate = {};
  rawRows.forEach((item) => {
    const groupKey = `${item.bienSo}_${item.ngayChuan}`;
    if (!groupedByVehicleAndDate[groupKey]) {
      groupedByVehicleAndDate[groupKey] = [];
    }
    groupedByVehicleAndDate[groupKey].push(item);
  });

  const finalizedRows = [];

  Object.keys(groupedByVehicleAndDate).forEach((key) => {
    const items = groupedByVehicleAndDate[key];
    items.sort((a, b) => a.thoiGianBatDauOnly.localeCompare(b.thoiGianBatDauOnly));

    let currentChuyen = 1;

    items.forEach((item, idx) => {
      const startIsKho55 = isCoordNearKho55(item.toaDoBatDau);
      const endIsKho55 = isCoordNearKho55(item.toaDoKetThuc);
      const currIsBothKho55 = startIsKho55 && endIsKho55;

      const nextItem = items[idx + 1];
      const nextStartIsKho55 = nextItem ? isCoordNearKho55(nextItem.toaDoBatDau) : false;
      const nextEndIsKho55 = nextItem ? isCoordNearKho55(nextItem.toaDoKetThuc) : false;
      const nextIsBothKho55 = nextStartIsKho55 && nextEndIsKho55;

      const isBothAdjacentKho55 = currIsBothKho55 && nextIsBothKho55;

      item.chuyenVtracking = currentChuyen;
      item._endIsKho55 = endIsKho55;

      if (endIsKho55 && !isBothAdjacentKho55) {
        currentChuyen++;
      }
    });

    items.forEach((item, idx) => {
      let thoiGianDau = "00:00:00";
      const nextItem = items[idx + 1];
      const isLastItemOfTripAtKho55 =
        item._endIsKho55 && (!nextItem || nextItem.chuyenVtracking !== item.chuyenVtracking);

      if (!isLastItemOfTripAtKho55 && nextItem) {
        thoiGianDau = calculateParkingTime(item.thoiGianKetThucOnly, nextItem.thoiGianBatDauOnly);
      }

      item.thoiGianDau = thoiGianDau;
      delete item._endIsKho55;
    });

    const tripGroups = {};
    items.forEach((item) => {
      const cNum = item.chuyenVtracking;
      if (!tripGroups[cNum]) {
        tripGroups[cNum] = { totalKm: 0 };
      }
      tripGroups[cNum].totalKm += item.quangDuong;
    });

    items.forEach((item) => {
      const groupInfo = tripGroups[item.chuyenVtracking];
      item.kmChuyenVtracking = Number(groupInfo.totalKm.toFixed(2));
      item.kmChuyenDiVtracking = 0;
      item.kmChuyenVeVtracking = 0;

      finalizedRows.push(item);
    });
  });

  return finalizedRows;
}

// 📊 HÀM GOM NHÓM DỮ LIỆU ĐỂ TẠO BẢNG KHACHHANGVUNG
function generateKhachHangVungReport(routeDataMap) {
  const groupMap = {};
  const addToGroup = (doiTuong, vung, htGiaoNhan, nganh, nam, thang, tl, dt) => {
    const key = `${doiTuong}_${vung}_${htGiaoNhan}_${nganh}_${nam}`;
    if (!groupMap[key]) {
      groupMap[key] = {
        doiTuong: doiTuong,
        vungTieuThu: vung,
        htGiaoNhan: htGiaoNhan,
        nganh: nganh,
        nam: nam,
        trongLuongMonths: {},
        doanhThuMonths: {}
      };
      for (let m = 1; m <= 12; m++) {
        groupMap[key].trongLuongMonths[m] = 0;
        groupMap[key].doanhThuMonths[m] = 0;
      }
    }
    groupMap[key].trongLuongMonths[thang] += tl;
    groupMap[key].doanhThuMonths[thang] += dt;
  };

  Object.values(routeDataMap).forEach((item) => {
    const trangThaiDuyet = item.duyet ? item.duyet.toString().trim() : "";
    if (trangThaiDuyet !== "Đã giao hàng" && trangThaiDuyet !== "Đã xuất kho" && trangThaiDuyet !== "Đang giao hàng") {
      return;
    }
    const doiTuong = item.doiTuong;
    const vung = item.vungTieuThu || "Chưa xác định";
    const thang = item.thang;
    const nam = item.nam || "Chưa xác định";
    if (!doiTuong || !thang || thang < 1 || thang > 12) return;
    const htGoc = item.htGiaoNhan ? item.htGiaoNhan.toString().trim() : "";
    const isGuiChanh = htGoc.includes("Gửi chành");
    const nganhCuThe = item.nganh || "Khác";
    const tl = item.tTai || 0;
    const dt = item.thanhTien || 0;

    if (isGuiChanh) {
      addToGroup(doiTuong, vung, "Gửi chành", nganhCuThe, nam, thang, tl, dt);
      addToGroup(doiTuong, vung, "Gửi chành", "All", nam, thang, tl, dt);
    }
    addToGroup(doiTuong, vung, "Tổng giao", nganhCuThe, nam, thang, tl, dt);
    addToGroup(doiTuong, vung, "Tổng giao", "All", nam, thang, tl, dt);
  });

  const finalRecords = [];
  Object.values(groupMap).forEach((group) => {
    const record = {
      doiTuong: group.doiTuong,
      vungTieuThu: group.vungTieuThu,
      htGiaoNhan: group.htGiaoNhan,
      nganh: group.nganh,
      nam: group.nam
    };
    for (let m = 1; m <= 12; m++) {
      record[`TL${m}`] = Number(group.trongLuongMonths[m].toFixed(2));
      record[`DT${m}`] = Number(group.doanhThuMonths[m].toFixed(2));
    }
    finalRecords.push(record);
  });
  return finalRecords;
}

function isEligibleForVTracking(item) {
  const statusDuyet = item.duyet ? item.duyet.toString().trim() : "";
  return statusDuyet === "Đã giao hàng" || statusDuyet === "Đang giao hàng" || statusDuyet === "Đã xuất kho";
}

// --- CÁC HÀM HỖ TRỢ TÍNH PHÂN BỔ XE (PHANBOXE) ---
function laDonDaGiaoHopLe(don) {
  const statusDuyet = don?.duyet ? don.duyet.toString().trim() : "";
  return statusDuyet === "Đã giao hàng" || statusDuyet === "Đã xuất kho" || statusDuyet === "Đang giao hàng";
}

function chuanHoaBienSoXe(xe) {
  return String(xe || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function layNgayChuyenDon(don) {
  const raw = don?.ngayThangNam || don?.batDauGiaoHang || don?.ketThucGiaoHang || don?.ngayxuatKho || "";
  return String(raw).split(" ")[0].trim();
}

function parseDateObjVN(dateStr) {
  if (!dateStr) return null;
  if (dateStr.includes("/")) {
    const [d, m, y] = dateStr.split("/").map((v) => parseInt(v, 10));
    if (y && m && d) return new Date(y, m - 1, d);
  } else if (dateStr.includes("-")) {
    const parts = dateStr.split("-");
    if (parts[0].length === 4) {
      const [y, m, d] = parts.map((v) => parseInt(v, 10));
      if (y && m && d) return new Date(y, m - 1, d);
    } else {
      const [d, m, y] = parts.map((v) => parseInt(v, 10));
      if (y && m && d) return new Date(y, m - 1, d);
    }
  }
  const dt = new Date(dateStr);
  return isNaN(dt.getTime()) ? null : dt;
}

function layGiaTriKmKetThucSo(don) {
  if (!don || don.kmKetThucGiaoHang === undefined || don.kmKetThucGiaoHang === null) return Infinity;
  const str = String(don.kmKetThucGiaoHang).trim();
  if (str === "") return Infinity;
  const num = Number(str);
  return isNaN(num) ? Infinity : num;
}

function soSanhDonTheoKmVaThoiGian(a, b) {
  const kmA = layGiaTriKmKetThucSo(a);
  const kmB = layGiaTriKmKetThucSo(b);
  if (kmA !== kmB) return kmA - kmB;

  const tA = a?.ketThucGiaoHang ? String(a.ketThucGiaoHang).trim().split(" ").pop() : "99:99:99";
  const tB = b?.ketThucGiaoHang ? String(b.ketThucGiaoHang).trim().split(" ").pop() : "99:99:99";
  if (tA !== tB) return tA.localeCompare(tB);

  return String(a?.maPhieu || "").localeCompare(String(b?.maPhieu || ""));
}

function sapXepDonTheoKmKetThuc(dons) {
  return [...(dons || [])].sort(soSanhDonTheoKmVaThoiGian);
}

function tinhKmDiChuyen(sortedDons) {
  if (!sortedDons || sortedDons.length === 0) return 0;
  const first = sortedDons[0];
  if ((parseFloat(first.kmChuyenDiVtracking) || 0) > 0) {
    return parseFloat(first.kmChuyenDiVtracking) || 0;
  }
  const start = parseFloat(first.kmBatDauGiaoHang) || 0;
  const end = parseFloat(sortedDons[sortedDons.length - 1].kmKetThucGiaoHang) || 0;
  return end > start ? Number((end - start).toFixed(2)) : 0;
}

function tinhKmVeChuyen(trip, idx, dsChuyenDayDu, ptList = []) {
  const firstDon = trip._sortedDons?.[0];
  if (firstDon && (parseFloat(firstDon.kmChuyenVeVtracking) || 0) > 0) {
    return parseFloat(firstDon.kmChuyenVeVtracking) || 0;
  }
  if (firstDon && (parseFloat(firstDon.kmChuyenVtracking) || 0) > 0) {
    const total = parseFloat(firstDon.kmChuyenVtracking) || 0;
    return Math.max(0, Number((total - (trip._kmDi || 0)).toFixed(2)));
  }
  return 0;
}

function layNguongNoiO(ptList, bienSo, dateObj) {
  const xeKey = chuanHoaBienSoXe(bienSo);
  const found = (ptList || []).find((pt) => chuanHoaBienSoXe(pt.phuongTien || pt.bienSo || pt.id) === xeKey);
  return found ? (Number(found.nguongNoiO ?? found.noiO ?? found.dinhMucNoiO) || 0) : 0;
}

function timCoCauLuong(cocauList, tenNhanSu, dateObj, chucVu = "Tài xế") {
  if (!tenNhanSu || !Array.isArray(cocauList)) return null;
  const tenNorm = String(tenNhanSu).trim().toLowerCase();
  return (
    cocauList.find((c) => {
      const cName = String(c.hoTen || c.ten || c.taiXe || c.nhanVien || "").trim().toLowerCase();
      return cName === tenNorm;
    }) || null
  );
}

function tinhLuongSanLuongDon(don, cocauDon) {
  const tai = Number(don?.tTai) || 0;
  const donGiaSL = cocauDon ? (Number(cocauDon.donGiaSanLuong ?? cocauDon.donGiaSL ?? cocauDon.luongSanLuong) || 0) : 0;
  return tai * donGiaSL;
}

function tinhPhiTinhChuyen(trip, kmChuyen, noiO, dsTaiXe, dsGiaoNhan) {
  const fromDon = (trip._sortedDons || []).reduce((sum, d) => sum + (Number(d.phiTinh) || 0), 0);
  return fromDon;
}

function generatePhanBoXeRecords(tuyenDuongList, ptList, cocauList) {
  const tripMap = {};

  (tuyenDuongList || []).forEach((don) => {
    if (!laDonDaGiaoHopLe(don)) return;
    const xe = String(don.phuongTien || "").trim();
    if (!xe || xe.toLowerCase().includes("xe máy")) return;

    const xeKey = chuanHoaBienSoXe(xe);
    const ngayStr = layNgayChuyenDon(don);
    const dateObj = parseDateObjVN(ngayStr);
    const soChuyenRaw =
      don.chuyenVtracking !== undefined &&
      don.chuyenVtracking !== null &&
      String(don.chuyenVtracking).trim() !== ""
        ? don.chuyenVtracking
        : don.chuyen || 1;
    const soChuyen = Number(soChuyenRaw) || 1;
    const key = `${xeKey}___${ngayStr}___${soChuyen}`;

    if (!tripMap[key]) {
      tripMap[key] = {
        key,
        xeKey,
        bienSo: xe.toUpperCase(),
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
    trip._kmVe = tinhKmVeChuyen(trip, idx, dsChuyenDayDu, ptList);
    trip._kmChuyen = trip._kmDi + trip._kmVe;
  });

  const vehicleMonthBuckets = {};

  const ensureBucket = (nam, thang, xeKey, phuongTienHienThi) => {
    const mm = String(thang).padStart(2, "0");
    const ymKey = `${nam}-${mm}`;
    const bucketKey = `${ymKey}_${xeKey}`;
    if (!vehicleMonthBuckets[bucketKey]) {
      vehicleMonthBuckets[bucketKey] = {
        nam,
        thang,
        ymKey,
        xeKey,
        phuongTien: phuongTienHienThi,
        luongKm: { chiPhiGoc: 0, tienSon: 0, tienTBVS: 0 },
        luongSanLuong: { chiPhiGoc: 0, tienSon: 0, tienTBVS: 0 }
      };
    }
    return vehicleMonthBuckets[bucketKey];
  };

  dsChuyenDayDu.forEach((trip) => {
    const nam = trip.dateObj ? trip.dateObj.getFullYear() : Number(trip.dons[0]?.nam);
    const thang = trip.dateObj ? trip.dateObj.getMonth() + 1 : Number(trip.dons[0]?.thang);
    if (!nam || !thang || thang < 1 || thang > 12) return;

    const bucket = ensureBucket(nam, thang, trip.xeKey, trip.bienSo);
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
      const kho = don.khoXuat !== undefined && don.khoXuat !== null ? String(don.khoXuat).trim() : "";
      if (kho === "41") taiSon += tai;
      else if (kho === "61" || kho === "69") taiTbvs += tai;

      const tenTxDon =
        don.taiXe && String(don.taiXe).trim() !== "" ? String(don.taiXe).trim() : dsTaiXe[0] || "";
      const cocauDon = tenTxDon
        ? timCoCauLuong(cocauList, tenTxDon, trip.dateObj, "Tài xế")
        : null;
      const luongDon = tinhLuongSanLuongDon(don, cocauDon);

      luongSanLuongAll += luongDon;
      if (kho === "41") luongSanLuongSon += luongDon;
      else if (kho === "61" || kho === "69") luongSanLuongTbvs += luongDon;
    });

    const tongTaiChuyen = taiSon + taiTbvs;
    const noiO = layNguongNoiO(ptList, trip.bienSo, trip.dateObj);
    const isNoiO = trip._kmChuyen <= noiO;
    const cocauTx = timCoCauLuong(cocauList, dsTaiXe[0] || "", trip.dateObj, "Tài xế");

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

    bucket.luongKm.chiPhiGoc += tongLuongKmVaPhiTinh;
    bucket.luongKm.tienSon += phanSonLuongKm;
    bucket.luongKm.tienTBVS += phanTbvsLuongKm;

    bucket.luongSanLuong.chiPhiGoc += Math.round(luongSanLuongAll);
    bucket.luongSanLuong.tienSon += Math.round(luongSanLuongSon);
    bucket.luongSanLuong.tienTBVS += Math.round(luongSanLuongTbvs);
  });

  const records = [];
  Object.values(vehicleMonthBuckets)
    .sort((a, b) => a.ymKey.localeCompare(b.ymKey) || a.phuongTien.localeCompare(b.phuongTien))
    .forEach((b) => {
      const safePhuongTienId = b.phuongTien.replace(/[.#$\[\]\s]/g, "_");

      const idLuongKm = `${b.ymKey}_${safePhuongTienId}_luongKm`;
      records.push({
        IDPhanBo: idLuongKm,
        phuongTien: b.phuongTien,
        thang: b.thang,
        nam: b.nam,
        hangMuc: "Lương km",
        chiPhiGoc: b.luongKm.chiPhiGoc,
        tienSon: b.luongKm.tienSon,
        tienTBVS: b.luongKm.tienTBVS,
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      });

      const idLuongSL = `${b.ymKey}_${safePhuongTienId}_luongSanLuong`;
      records.push({
        IDPhanBo: idLuongSL,
        phuongTien: b.phuongTien,
        thang: b.thang,
        nam: b.nam,
        hangMuc: "Lương sản lượng",
        chiPhiGoc: b.luongSanLuong.chiPhiGoc,
        tienSon: b.luongSanLuong.tienSon,
        tienTBVS: b.luongSanLuong.tienTBVS,
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      });
    });

  return records;
}

// =========================================================================
// TÍNH TOÁN KM THỰC TẾ (kmChuyenDi, kmChuyenVe, kmChuyen, kmKhach)
// =========================================================================
function coDuLieuGiaoHangKm(data) {
  if (!data) return false;
  const hasBD = data.batDauGiaoHang !== undefined && data.batDauGiaoHang !== null && String(data.batDauGiaoHang).trim() !== "";
  const hasKT = data.ketThucGiaoHang !== undefined && data.ketThucGiaoHang !== null && String(data.ketThucGiaoHang).trim() !== "";
  const hasKmBD = data.kmBatDauGiaoHang !== undefined && data.kmBatDauGiaoHang !== null && String(data.kmBatDauGiaoHang).trim() !== "";
  const hasKmKT = data.kmKetThucGiaoHang !== undefined && data.kmKetThucGiaoHang !== null && String(data.kmKetThucGiaoHang).trim() !== "";
  return hasBD || hasKT || hasKmBD || hasKmKT;
}

function laDonThuocNhomDaGiaoKm(data) {
  const duyetVal = data && data.duyet ? String(data.duyet).trim() : "";
  if (duyetVal === "Đã giao hàng" || duyetVal === "Đang giao hàng") return true;
  if (duyetVal === "Đã xuất kho" && coDuLieuGiaoHangKm(data)) return true;
  return false;
}

function layKhoangKyCuaNgay(dateObj) {
  const y = dateObj.getFullYear();
  const m = dateObj.getMonth();
  const d = dateObj.getDate();
  if (d >= 16) {
    return {
      periodKey: `${y}-${String(m + 1).padStart(2, '0')}_16-cuoi`,
      ngayKySau: new Date(y, m + 1, 1)
    };
  }
  return {
    periodKey: `${y}-${String(m + 1).padStart(2, '0')}_01-15`,
    ngayKySau: new Date(y, m, 16)
  };
}

async function fetchPhuongTienMap() {
  const snap = await db.collection('PHUONGTIEN').get();
  const ptByBienSo = {};
  snap.forEach((docSnap) => {
    const d = docSnap.data() || {};
    const bienSo = (d.bienSo || "").toString().trim();
    if (!bienSo) return;
    const key = bienSo.toUpperCase();
    const dateApDung = parseDateObjVN(d.ngayApDung) || new Date(2000, 0, 1);
    if (!ptByBienSo[key]) ptByBienSo[key] = [];
    ptByBienSo[key].push({ ...d, _dateApDung: dateApDung });
  });

  Object.keys(ptByBienSo).forEach((key) => {
    ptByBienSo[key].sort((a, b) => a._dateApDung - b._dateApDung);
  });
  return ptByBienSo;
}

function boSungKmThucTeChoTuyenDuong(tuyenDuongMemoryList, ptByBienSo) {
  const vehiclePeriodTrips = {};

  tuyenDuongMemoryList.forEach((don) => {
    const bienSo = (don.phuongTien || "").toString().trim();
    if (!bienSo) return;
    const bienSoKey = bienSo.toUpperCase();
    if (!ptByBienSo[bienSoKey]) return;
    if (!laDonThuocNhomDaGiaoKm(don)) return;

    const rawNgay = don.ngayThangNam || layNgayChuyenDon(don);
    const dateObj = parseDateObjVN(rawNgay);
    if (!dateObj) return;

    const { periodKey, ngayKySau } = layKhoangKyCuaNgay(dateObj);
    const vpKey = `${bienSoKey}___${periodKey}`;
    const ngayKey = String(rawNgay).split(" ")[0].trim();
    const soChuyen = (don.chuyenVtracking !== undefined && don.chuyenVtracking !== null && don.chuyenVtracking !== "")
      ? Number(don.chuyenVtracking) || 1
      : 1;
    const tripKey = `${ngayKey}_CHUYEN_${soChuyen}`;

    if (!vehiclePeriodTrips[vpKey]) {
      vehiclePeriodTrips[vpKey] = {
        bienSoKey,
        ngayKySau,
        tripsMap: {}
      };
    }
    if (!vehiclePeriodTrips[vpKey].tripsMap[tripKey]) {
      vehiclePeriodTrips[vpKey].tripsMap[tripKey] = {
        ngayStr: ngayKey,
        dateObj,
        soChuyen,
        dons: []
      };
    }
    vehiclePeriodTrips[vpKey].tripsMap[tripKey].dons.push(don);
  });

  let updatedCount = 0;
  Object.values(vehiclePeriodTrips).forEach((group) => {
    const dsCauHinhXe = ptByBienSo[group.bienSoKey] || [];
    const cauHinhKySau = dsCauHinhXe.find((cfg) => cfg._dateApDung >= group.ngayKySau) || null;

    const dsChuyenTrongKy = Object.values(group.tripsMap).sort((a, b) => {
      if (a.dateObj - b.dateObj !== 0) return a.dateObj - b.dateObj;
      return a.soChuyen - b.soChuyen;
    });

    dsChuyenTrongKy.forEach((chuyen) => {
      chuyen.dons.sort(soSanhDonTheoKmVaThoiGian);
    });

    dsChuyenTrongKy.forEach((chuyen, idx) => {
      const isLastTripInPeriod = idx === dsChuyenTrongKy.length - 1;
      const donDau = chuyen.dons.length > 0 ? chuyen.dons[0] : null;
      const donCuoi = chuyen.dons.length > 0 ? chuyen.dons[chuyen.dons.length - 1] : null;

      const hasKmKT =
        donCuoi &&
        donCuoi.kmKetThucGiaoHang !== undefined &&
        donCuoi.kmKetThucGiaoHang !== null &&
        String(donCuoi.kmKetThucGiaoHang).trim() !== "";
      const kmKTCuoi = hasKmKT ? Number(donCuoi.kmKetThucGiaoHang) : NaN;

      const isChuyenCuoiChuaGiao = isLastTripInPeriod && (!hasKmKT || isNaN(kmKTCuoi) || kmKTCuoi === 0);

      let kmDi = 0;
      let kmVe = 0;
      let kmChuyen = 0;

      if (!isChuyenCuoiChuaGiao) {
        if (donDau && donCuoi) {
          const hasKmBD =
            donDau.kmBatDauGiaoHang !== undefined &&
            donDau.kmBatDauGiaoHang !== null &&
            String(donDau.kmBatDauGiaoHang).trim() !== "";
          const kmBDDau = hasKmBD ? Number(donDau.kmBatDauGiaoHang) : NaN;
          if (!isNaN(kmBDDau) && !isNaN(kmKTCuoi)) {
            kmDi = kmKTCuoi - kmBDDau;
          }
        }

        if (donCuoi && !isNaN(kmKTCuoi)) {
          if (isLastTripInPeriod) {
            const hasKmDauKySau =
              cauHinhKySau &&
              cauHinhKySau.kmDauKy !== undefined &&
              cauHinhKySau.kmDauKy !== null &&
              String(cauHinhKySau.kmDauKy).trim() !== "";
            const kmDauKySau = hasKmDauKySau ? Number(cauHinhKySau.kmDauKy) : NaN;
            if (!isNaN(kmDauKySau)) {
              kmVe = kmDauKySau - kmKTCuoi;
            }
          } else {
            const chuyenKeTiep = dsChuyenTrongKy[idx + 1];
            if (chuyenKeTiep && chuyenKeTiep.dons.length > 0) {
              const rawKmBDSau = chuyenKeTiep.dons[0].kmBatDauGiaoHang;
              const hasKmBDSau =
                rawKmBDSau !== undefined &&
                rawKmBDSau !== null &&
                String(rawKmBDSau).trim() !== "";
              const kmBDChuyenSau = hasKmBDSau ? Number(rawKmBDSau) : NaN;
              if (!isNaN(kmBDChuyenSau)) {
                kmVe = kmBDChuyenSau - kmKTCuoi;
              }
            }
          }
        }

        kmChuyen = kmDi + kmVe;
      }

      const groupedStops = {};
      const donKmList = chuyen.dons.map((don, index) => {
        let kmGiaoDon = 0;
        const hasKmKTDon = don.kmKetThucGiaoHang !== undefined && don.kmKetThucGiaoHang !== null && String(don.kmKetThucGiaoHang).trim() !== "";
        const kmKT = hasKmKTDon ? Number(don.kmKetThucGiaoHang) : NaN;

        if (!isNaN(kmKT)) {
          if (index === 0) {
            const hasKmBD = don.kmBatDauGiaoHang !== undefined && don.kmBatDauGiaoHang !== null && String(don.kmBatDauGiaoHang).trim() !== "";
            const kmBD = hasKmBD ? Number(don.kmBatDauGiaoHang) : NaN;
            if (!isNaN(kmBD)) kmGiaoDon = kmKT - kmBD;
          } else {
            const rawKmKTTruoc = chuyen.dons[index - 1]?.kmKetThucGiaoHang;
            const hasKmKTTruoc = rawKmKTTruoc !== undefined && rawKmKTTruoc !== null && String(rawKmKTTruoc).trim() !== "";
            const kmKTTruoc = hasKmKTTruoc ? Number(rawKmKTTruoc) : NaN;
            if (!isNaN(kmKTTruoc)) kmGiaoDon = kmKT - kmKTTruoc;
          }
        }

        const dtKey = String(don.doiTuong || "").trim().toLowerCase();
        const dvKey = String(don.dinhVi || "").trim();
        const groupKey = `${dtKey}___${dvKey}`;

        if (!groupedStops[groupKey]) {
          groupedStops[groupKey] = {
            tongKm: 0,
            dons: []
          };
        }
        groupedStops[groupKey].tongKm += kmGiaoDon;
        groupedStops[groupKey].dons.push(don);

        return { don, groupKey };
      });

      const daGanNhom = new Set();
      donKmList.forEach(({ don, groupKey }) => {
        const kmKhachNhom = !daGanNhom.has(groupKey)
          ? Number(groupedStops[groupKey].tongKm.toFixed(2))
          : 0;
        daGanNhom.add(groupKey);

        don.kmChuyenDi = kmDi;
        don.kmChuyenVe = kmVe;
        don.kmChuyen = kmChuyen;
        don.kmKhach = kmKhachNhom;
        updatedCount++;
      });
    });
  });

  return updatedCount;
}

// =========================================================================
// TÍNH TOÁN 10 CỘT PHÂN BỔ CHI PHÍ VC (GIỐNG LOGIC XUẤT PDF TRONG PHANBO.js)
// =========================================================================
function loaiBoDauVN(str) {
  if (!str || typeof str !== "string") return "";
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

function chuanHoaKeyTenVN(str) {
  return loaiBoDauVN(str || "").replace(/[^a-z0-9]/g, "");
}

function dinhDangNgayDdMmYyyyVN(ngayStr) {
  const d = parseDateObjVN(ngayStr);
  if (!d || Number.isNaN(d.getTime())) return String(ngayStr || "").trim().split(" ")[0];
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function layCauHinhPhuongTienPB(ptList, bienSo, dateObj) {
  const xeClean = String(bienSo || "").trim().toUpperCase();
  const list = (ptList || []).filter(
    (p) => String(p.bienSo || p.id || "").trim().toUpperCase() === xeClean
  );
  if (list.length === 0) return null;
  list.sort((a, b) => (a._dateApDung?.getTime() || 0) - (b._dateApDung?.getTime() || 0));
  let chosen = list[0];
  if (dateObj && !Number.isNaN(dateObj.getTime())) {
    for (const cfg of list) {
      if (cfg._dateApDung && cfg._dateApDung <= dateObj) chosen = cfg;
    }
  }
  return chosen;
}

function layNguongNoiOPB(ptList, bienSo, dateObj) {
  const chosen = layCauHinhPhuongTienPB(ptList, bienSo, dateObj);
  if (!chosen) return 60;
  const noiO = Number(chosen.noiO);
  return Number.isNaN(noiO) ? 60 : noiO;
}

function layDinhMucNhienLieuPB(ptList, bienSo, dateObj) {
  const chosen = layCauHinhPhuongTienPB(ptList, bienSo, dateObj);
  if (!chosen) return 0.16;
  const dinhMuc = Number(chosen.dinhMuc);
  return Number.isNaN(dinhMuc) ? 0.16 : dinhMuc;
}

function timCoCauLuongPB(cocauList, tenNhanVien, dateObj, chucVuYeuCau = "Tài xế") {
  const targetKey = chuanHoaKeyTenVN(tenNhanVien);
  if (!targetKey || !Array.isArray(cocauList) || cocauList.length === 0) return null;
  const roleKey = chuanHoaKeyTenVN(chucVuYeuCau);
  const candidates = cocauList.filter((c) => {
    if (roleKey && c.chucVu) {
      const cRole = chuanHoaKeyTenVN(c.chucVu);
      if (cRole && cRole !== roleKey) return false;
    }
    const cKey = chuanHoaKeyTenVN(
      c._tenKey || c.tenNhanVien || c.taiXe || c.hoTen || c.tenTaiXe || c.id || ""
    );
    return cKey && (cKey === targetKey || cKey.startsWith(targetKey) || targetKey.startsWith(cKey));
  });
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => (a._dateApDung?.getTime() || 0) - (b._dateApDung?.getTime() || 0));
  let chosen = candidates[0];
  if (dateObj && !Number.isNaN(dateObj.getTime())) {
    for (const item of candidates) {
      if (item._dateApDung && item._dateApDung <= dateObj) chosen = item;
    }
  }
  return chosen;
}

function tinhLuongSanLuongDonPB(don, cocauTx) {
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

function layDonGiaDauGanNhatTruocDoPB(nhienLieuList, bienSo, dateObj) {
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
      23, 59, 59, 999
    ).getTime();
    for (const nl of list) {
      const t = nl._dateDo?.getTime() || 0;
      if (t <= endDayMs) prior = nl;
    }
  }
  const picked = prior || list[list.length - 1];
  return Number(picked.donGia) || 0;
}

function khopChuyenPhiPB(record, bienSo, ngayChuan, soChuyen) {
  if (String(record.bienSo || "").trim().toUpperCase() !== String(bienSo || "").trim().toUpperCase()) {
    return false;
  }
  const recNgay = dinhDangNgayDdMmYyyyVN(record.ngay || record.ngayThangNam || "");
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

function tinhPhiTinhChuyenPB(trip, kmChuyen, nguongNoiO, dsTaiXe, dsGiaoNhan) {
  const dons = trip.dons || [];
  const khoiLuongKg = dons.reduce((sum, d) => {
    const tai = Number(d.tTai);
    if (!Number.isNaN(tai) && d.tTai !== undefined && d.tTai !== null && String(d.tTai).trim() !== "") {
      return sum + tai;
    }
    return sum + (Number(d.sonTbvsKg) || 0) + (Number(d.botTretKg) || 0);
  }, 0);
  const kmDiVe = Number(kmChuyen) || 0;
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

async function fetchDuLieuPhuTroPhanBo() {
  const [ptSnap, clSnap, nlSnap, epSnap, bcpSnap] = await Promise.all([
    db.collection("PHUONGTIEN").get(),
    db.collection("COCAU-LUONG").get(),
    db.collection("NHIENLIEU").get(),
    db.collection("EPASS").get(),
    db.collection("BENCAUPHA").get()
  ]);

  const ptList = ptSnap.docs.map((d) => {
    const data = d.data() || {};
    return {
      id: d.id,
      ...data,
      _dateApDung: parseDateObjVN(data.ngayApDung) || new Date(2000, 0, 1)
    };
  });

  const cocauList = clSnap.docs.map((d) => {
    const data = d.data() || {};
    const docPrefix = d.id.split("_")[0] || d.id;
    return {
      id: d.id,
      ...data,
      _tenKey: data.tenNhanVien || data.taiXe || data.hoTen || data.tenTaiXe || docPrefix,
      _dateApDung: parseDateObjVN(data.ngayApDung || data.tuNgay) || new Date(2000, 0, 1)
    };
  });

  const nhienLieuList = nlSnap.docs.map((d) => {
    const data = d.data() || {};
    const dateDo =
      parseDateObjVN(data.ngayDo) ||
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

  return { ptList, cocauList, nhienLieuList, epassList, benCauPhaList };
}

function boSungChiPhiPhanBoChoTuyenDuong(tuyenDuongMemoryList, refData) {
  const tapBienSoPhuongTien = new Set();
  (refData.ptList || []).forEach((p) => {
    const bs = String(p?.bienSo || p?.id || "").trim().toUpperCase();
    if (bs) tapBienSoPhuongTien.add(bs);
  });

  const tripMap = {};
  (tuyenDuongMemoryList || []).forEach((don) => {
    don.dauTieuThu = 0;
    don.dauDonGia = 0;
    don.dauThanhTien = 0;
    don.luongKm = 0;
    don.phiTinh = 0;
    don.BOT = 0;
    don.luongSanLuong = 0;
    don.tongPhiVC = 0;
    don.phanBoSon = 0;
    don.phanBoTBVS = 0;

    if (!laDonThuocNhomDaGiaoKm(don)) return;
    const xe = String(don.phuongTien || "").trim();
    if (!xe || xe.toLowerCase().includes("xe máy")) return;
    if (!tapBienSoPhuongTien.has(xe.toUpperCase())) return;

    const ngayStr = dinhDangNgayDdMmYyyyVN(layNgayChuyenDon(don));
    const soChuyenRaw =
      don.chuyenVtracking !== undefined &&
      don.chuyenVtracking !== null &&
      String(don.chuyenVtracking).trim() !== ""
        ? don.chuyenVtracking
        : don.chuyen || 1;
    const soChuyen = Number(soChuyenRaw) || 1;
    const key = `${xe}___${ngayStr}___${soChuyen}`;

    if (!tripMap[key]) {
      tripMap[key] = {
        key,
        bienSo: xe,
        ngayStr,
        dateObj: parseDateObjVN(ngayStr),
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

  let updatedCount = 0;

  dsChuyen.forEach((trip) => {
    const sortedDons = sapXepDonTheoKmKetThuc(trip.dons);
    if (sortedDons.length === 0) return;

    const kmChuyen = Number(sortedDons[0].kmChuyen) || 0;
    const noiO = layNguongNoiOPB(refData.ptList, trip.bienSo, trip.dateObj);
    const dinhMucChuyen = layDinhMucNhienLieuPB(refData.ptList, trip.bienSo, trip.dateObj);
    const isNoiO = kmChuyen <= noiO;

    const dsTaiXe = Array.from(trip.taiXeSet);
    const dsGiaoNhan = Array.from(trip.giaoNhanSet);
    const cocauTx = timCoCauLuongPB(refData.cocauList, dsTaiXe[0] || "", trip.dateObj, "Tài xế");

    const tieuHaoLit = Number((kmChuyen * dinhMucChuyen).toFixed(2));
    const donGiaKm = cocauTx
      ? isNoiO
        ? Number(cocauTx.donGiaNoiO ?? cocauTx.donGiaKmNoiO ?? cocauTx.luongKmNoiO) || 0
        : Number(cocauTx.donGiaNgoaiO ?? cocauTx.donGiaKmNgoaiO ?? cocauTx.luongKmNgoaiO) || 0
      : 0;
    const luongKmChuyen = Math.round(kmChuyen * donGiaKm);
    const donGiaDau = layDonGiaDauGanNhatTruocDoPB(refData.nhienLieuList, trip.bienSo, trip.dateObj);
    const phiDauChuyen = Math.round(tieuHaoLit * donGiaDau);

    const phiEpassChuyen = Math.round(
      (refData.epassList || [])
        .filter((ep) => khopChuyenPhiPB(ep, trip.bienSo, trip.ngayStr, trip.soChuyen))
        .reduce((sum, ep) => sum + (Number(ep.soTien) || 0), 0)
    );
    const phiBenCauPhaChuyen = Math.round(
      (refData.benCauPhaList || [])
        .filter((bcp) => khopChuyenPhiPB(bcp, trip.bienSo, trip.ngayStr, trip.soChuyen))
        .reduce((sum, bcp) => sum + (Number(bcp.soTien) || 0), 0)
    );
    const epassPhaBenChuyen = phiEpassChuyen + phiBenCauPhaChuyen;
    const phiTinhChuyen = tinhPhiTinhChuyenPB(trip, kmChuyen, noiO, dsTaiXe, dsGiaoNhan);

    const totalTaiDon = sortedDons.reduce((sum, d) => sum + (Number(d.tTai) || 0), 0);
    const donCount = sortedDons.length;

    let congDonLit = 0;
    sortedDons.forEach((don, idx) => {
      const taiDon = Number(don.tTai) || 0;
      const ratioDon = totalTaiDon > 0 ? taiDon / totalTaiDon : 1 / donCount;

      let litDon = 0;
      if (idx === donCount - 1 && tieuHaoLit !== 0) {
        litDon = Number((tieuHaoLit - congDonLit).toFixed(2));
      } else {
        litDon = Number((tieuHaoLit * ratioDon).toFixed(2));
        congDonLit += litDon;
      }

      const tenTxDon =
        don.taiXe && String(don.taiXe).trim() !== ""
          ? String(don.taiXe).trim()
          : dsTaiXe[0] || "";
      const cocauDon = tenTxDon
        ? timCoCauLuongPB(refData.cocauList, tenTxDon, trip.dateObj, "Tài xế")
        : null;
      const luongSanLuongDon = Math.round(tinhLuongSanLuongDonPB(don, cocauDon));

      const dauThanhTien = Math.round(phiDauChuyen * ratioDon);
      const luongKm = Math.round(luongKmChuyen * ratioDon);
      const phiTinh = Math.round(phiTinhChuyen * ratioDon);
      const bot = Math.round(epassPhaBenChuyen * ratioDon);

      const phiChungDon = dauThanhTien + luongKm + phiTinh + bot;
      const tongPhiVC = phiChungDon + luongSanLuongDon;

      const kho = don.khoXuat !== undefined && don.khoXuat !== null ? String(don.khoXuat).trim() : "";
      const isTBVS = kho === "61" || kho === "69";
      const isSon = kho === "41";

      don.dauTieuThu = litDon;
      don.dauDonGia = donGiaDau;
      don.dauThanhTien = dauThanhTien;
      don.luongKm = luongKm;
      don.phiTinh = phiTinh;
      don.BOT = bot;
      don.luongSanLuong = luongSanLuongDon;
      don.tongPhiVC = tongPhiVC;
      don.phanBoSon = isSon ? tongPhiVC : 0;
      don.phanBoTBVS = isTBVS ? tongPhiVC : 0;

      updatedCount++;
    });
  });

  return updatedCount;
}

// =========================================================================
// TỔNG HỢP BẢNG CHIPHI-VANCHUYEN THEO THÁNG (Sơn, TBVS, ALL)
// =========================================================================
function chuanHoaBienSoChiphiVC(bs) {
  return String(bs || "").trim().toUpperCase().replace(/[\s.-]/g, "");
}

function layTienDinhPhiTheoNganhVC(d, nganh) {
  if (nganh === "Sơn") return Number(d.tienSon ?? 0) || 0;
  if (nganh === "TBVS") return Number(d.tienTBVS ?? 0) || 0;
  return Number(d.chiPhiGoc ?? d.tongTien ?? d.soTien ?? 0) || 0;
}

async function fetchChiPhiCoDinhMap(allowedVehiclesSet = null) {
  const snap = await db.collection("CHIPHI").get();
  const map = new Map();

  snap.forEach((docSnap) => {
    const d = docSnap.data() || {};
    const nam = Number(d.nam);
    const thang = Number(d.thang);
    const bienSoKey = chuanHoaBienSoChiphiVC(d.phuongTien || d.bienSo);
    if (!nam || !thang || thang < 1 || thang > 12 || !bienSoKey) return;
    if (allowedVehiclesSet && !allowedVehiclesSet.has(bienSoKey)) return;

    const hm = String(d.hangMuc || d.noiDung || "").trim().toLowerCase();
    const bucketKey = `${nam}_${thang}_${bienSoKey}`;
    if (!map.has(bucketKey)) {
      map.set(bucketKey, {
        bienSoGoc: String(d.phuongTien || d.bienSo || "").trim().toUpperCase(),
        Sơn: { thueXe: 0, luongViTriPhuCapBHXH: 0, dangKiemBaoHiem: 0, baoTriSuaChua: 0 },
        TBVS: { thueXe: 0, luongViTriPhuCapBHXH: 0, dangKiemBaoHiem: 0, baoTriSuaChua: 0 }
      });
    }
    const entry = map.get(bucketKey);

    ["Sơn", "TBVS"].forEach((nganh) => {
      if (hm === "bot" || hm === "nhiên liệu") return;

      const tien = layTienDinhPhiTheoNganhVC(d, nganh);
      if (!tien) return;

      if (hm === "thuê xe") {
        entry[nganh].thueXe += tien;
      } else if (hm === "lương vị trí, phụ cấp tx" || hm === "trích bh, cđ: tx") {
        entry[nganh].luongViTriPhuCapBHXH += tien;
      } else if (hm === "đăng kiểm" || hm === "bảo hiểm xe") {
        entry[nganh].dangKiemBaoHiem += tien;
      } else if (hm === "bảo trì, bảo dưỡng xe" || hm === "giám sát hành trình") {
        entry[nganh].baoTriSuaChua += tien;
      }
    });
  });

  return map;
}

function buildNhienLieuThangMap(nhienLieuList = [], allowedVehiclesSet = null) {
  const map = new Map();

  (nhienLieuList || []).forEach((nl) => {
    const bienSoRaw = String(nl.bienSo || nl.phuongTien || "").trim().toUpperCase();
    const bienSoKey = chuanHoaBienSoChiphiVC(bienSoRaw);
    if (!bienSoKey) return;
    if (allowedVehiclesSet && !allowedVehiclesSet.has(bienSoKey)) return;

    const dateObj = nl._dateDo || parseDateObjVN(nl.ngayDo || nl.ngay || "");
    const nam = Number(nl.nam) || (dateObj ? dateObj.getFullYear() : 0);
    const thang = Number(nl.thang) || (dateObj ? dateObj.getMonth() + 1 : 0);
    if (!nam || !thang || thang < 1 || thang > 12) return;

    const thanhTien = Number(
      nl.thanhTien ?? nl.tongTien ?? nl.soTien ?? ((Number(nl.soLit) || 0) * (Number(nl.donGia) || 0))
    ) || 0;

    const key = `${nam}_${thang}_${bienSoKey}`;
    if (!map.has(key)) {
      map.set(key, { bienSoGoc: bienSoRaw, nam, thang, tien: 0 });
    }
    map.get(key).tien += thanhTien;
  });

  return map;
}

function generateChiPhiVanChuyenTheoThang(
  tuyenDuongList,
  chiPhiCoDinhMap,
  allowedVehiclesSet = null,
  nhienLieuThangMap = new Map()
) {
  const recordsMap = new Map();
  const addedTripsByRecord = new Map();

  const getNganhSuffix = (nganh) => {
    if (nganh === "Sơn") return "SON";
    if (nganh === "TBVS") return "TBVS";
    return "ALL";
  };

  const ensureRecord = (nganh, bienSoKey, bienSoGoc, thang, nam) => {
    const docId = `${nam}_${String(thang).padStart(2, "0")}_${bienSoKey}_${getNganhSuffix(nganh)}`;
    if (!recordsMap.has(docId)) {
      const fixedKey = `${nam}_${thang}_${bienSoKey}`;
      const fixedEntryAll = chiPhiCoDinhMap.get(fixedKey);
      let fixedEntry = {
        thueXe: 0,
        luongViTriPhuCapBHXH: 0,
        dangKiemBaoHiem: 0,
        baoTriSuaChua: 0
      };

      if (fixedEntryAll) {
        if (nganh === "ALL") {
          const s = fixedEntryAll.Sơn;
          const t = fixedEntryAll.TBVS;
          fixedEntry = {
            thueXe: s.thueXe + t.thueXe,
            luongViTriPhuCapBHXH: s.luongViTriPhuCapBHXH + t.luongViTriPhuCapBHXH,
            dangKiemBaoHiem: s.dangKiemBaoHiem + t.dangKiemBaoHiem,
            baoTriSuaChua: s.baoTriSuaChua + t.baoTriSuaChua
          };
        } else {
          fixedEntry = fixedEntryAll[nganh] || fixedEntry;
        }
      }

      recordsMap.set(docId, {
        docId,
        nganh,
        bienSo: bienSoGoc || bienSoKey,
        thang,
        nam,
        thueXe: fixedEntry.thueXe,
        luongViTriPhuCapBHXH: fixedEntry.luongViTriPhuCapBHXH,
        dangKiemBaoHiem: fixedEntry.dangKiemBaoHiem,
        baoTriSuaChua: fixedEntry.baoTriSuaChua,
        nhienLieu: 0,
        phiCauDuong: 0,
        luongKm: 0,
        phiTinh: 0,
        luongSanLuong: 0,
        tongChiPhiVanChuyen: 0,
        tongDoanhThu: 0,
        tongSanLuong: 0,
        chiPhiTrenDoanhThu: 0,
        kmChuyen: 0,
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      });
    }
    return recordsMap.get(docId);
  };

  chiPhiCoDinhMap.forEach((entry, key) => {
    const [namStr, thangStr, bienSoKey] = key.split("_");
    if (allowedVehiclesSet && !allowedVehiclesSet.has(bienSoKey)) return;
    const nam = Number(namStr);
    const thang = Number(thangStr);
    ["Sơn", "TBVS"].forEach((nganh) => {
      const fx = entry[nganh];
      const hasAny =
        fx.thueXe || fx.luongViTriPhuCapBHXH || fx.dangKiemBaoHiem || fx.baoTriSuaChua;
      if (hasAny) {
        ensureRecord(nganh, bienSoKey, entry.bienSoGoc, thang, nam);
        ensureRecord("ALL", bienSoKey, entry.bienSoGoc, thang, nam);
      }
    });
  });

  nhienLieuThangMap.forEach((entry, key) => {
    const [namStr, thangStr, bienSoKey] = key.split("_");
    if (allowedVehiclesSet && !allowedVehiclesSet.has(bienSoKey)) return;
    const nam = Number(namStr);
    const thang = Number(thangStr);
    if (entry.tien) {
      ensureRecord("ALL", bienSoKey, entry.bienSoGoc, thang, nam);
    }
  });

  (tuyenDuongList || []).forEach((don) => {
    if (!laDonDaGiaoHopLe(don)) return;
    const nam = Number(don.nam);
    const thang = Number(don.thang);
    const bienSoRaw = String(don.phuongTien || don.bienSo || "").trim().toUpperCase();
    const bienSoKey = chuanHoaBienSoChiphiVC(bienSoRaw);
    if (!nam || !thang || thang < 1 || thang > 12 || !bienSoKey) return;
    if (allowedVehiclesSet && !allowedVehiclesSet.has(bienSoKey)) return;

    const kho = String(don.khoXuat || "").trim();
    let nganh = "";
    if (kho === "41") nganh = "Sơn";
    else if (kho === "61" || kho === "69") nganh = "TBVS";
    else return;

    const sanLuongDon = (Number(don.botTretKg) || 0) + (Number(don.sonTbvsKg) || 0);

    const ngayStr = dinhDangNgayDdMmYyyyVN(layNgayChuyenDon(don));
    const soChuyenRaw =
      don.chuyenVtracking !== undefined &&
      don.chuyenVtracking !== null &&
      String(don.chuyenVtracking).trim() !== ""
        ? don.chuyenVtracking
        : don.chuyen || 1;
    const tripKey = `${bienSoKey}___${ngayStr}___${Number(soChuyenRaw) || 1}`;

    const targets = [nganh, "ALL"];
    targets.forEach((targetNganh) => {
      const rec = ensureRecord(targetNganh, bienSoKey, bienSoRaw, thang, nam);
      if (targetNganh !== "ALL") {
        rec.nhienLieu += Number(don.dauThanhTien) || 0;
      }
      rec.phiCauDuong += Number(don.BOT) || 0;
      rec.luongKm += Number(don.luongKm) || 0;
      rec.phiTinh += Number(don.phiTinh) || 0;
      rec.luongSanLuong += Number(don.luongSanLuong) || 0;
      rec.tongDoanhThu += Number(don.thanhTien) || 0;
      rec.tongSanLuong += sanLuongDon;

      if (!addedTripsByRecord.has(rec.docId)) {
        addedTripsByRecord.set(rec.docId, new Set());
      }
      const seenTrips = addedTripsByRecord.get(rec.docId);
      if (!seenTrips.has(tripKey)) {
        seenTrips.add(tripKey);
        rec.kmChuyen += Number(don.kmChuyen) || 0;
      }
    });
  });

  const records = [];
  recordsMap.forEach((rec) => {
    if (rec.nganh === "ALL") {
      const nlKey = `${rec.nam}_${rec.thang}_${chuanHoaBienSoChiphiVC(rec.bienSo)}`;
      rec.nhienLieu = nhienLieuThangMap.get(nlKey)?.tien || 0;
    }

    rec.nhienLieu = Math.round(rec.nhienLieu);
    rec.phiCauDuong = Math.round(rec.phiCauDuong);
    rec.luongKm = Math.round(rec.luongKm);
    rec.phiTinh = Math.round(rec.phiTinh);
    rec.luongSanLuong = Math.round(rec.luongSanLuong);
    rec.tongDoanhThu = Math.round(rec.tongDoanhThu);
    rec.tongSanLuong = Number(rec.tongSanLuong.toFixed(2));
    rec.kmChuyen = Number(rec.kmChuyen.toFixed(2));

    rec.tongChiPhiVanChuyen = Math.round(
      rec.thueXe +
      rec.luongViTriPhuCapBHXH +
      rec.dangKiemBaoHiem +
      rec.baoTriSuaChua +
      rec.nhienLieu +
      rec.phiCauDuong +
      rec.luongKm +
      rec.phiTinh +
      rec.luongSanLuong
    );

    rec.chiPhiTrenDoanhThu =
      rec.tongDoanhThu > 0
        ? Number((rec.tongChiPhiVanChuyen / rec.tongDoanhThu).toFixed(4))
        : 0;

    records.push(rec);
  });

  return records;
}

// 4. TIẾN TRÌNH ĐỒNG BỘ CHÍNH & TRA CỨU CHÉO V-TRACKING
async function mainSync() {
  const drive = getDriveClient();
  console.log('🚀 1. Bắt đầu tiến trình cập nhật Tồn Kho...');
  let finalInventoryData = {};
  let invSuccessCount = 0;

  for (const [khoName, fileId] of Object.entries(ID_TONKHO)) {
    try {
      let catalogMap = null;
      if (ID_SANPHAM[khoName]) {
        const catalogBuffer = await downloadFileBuffer(drive, ID_SANPHAM[khoName]);
        catalogMap = parseCatalogToMap(catalogBuffer);
      }
      const buffer = await downloadFileBuffer(drive, fileId);
      const dataObject = parseInventoryToMap(buffer, khoName, catalogMap);
      if (Object.keys(dataObject).length > 0) {
        finalInventoryData[`Kho_${khoName}`] = dataObject;
        invSuccessCount++;
      }
    } catch (err) {
      console.error(`❌ Lỗi kết nối Kho ${khoName}:`, err.message);
    }
  }

  if (invSuccessCount > 0) {
    finalInventoryData["last_updated"] = admin.firestore.FieldValue.serverTimestamp();
    await db.collection('TONKHO').doc('KHO').set(finalInventoryData, { merge: true });
    console.log(`🎉 Đã cập nhật Tồn Kho lên Firestore!`);
  }

  console.log('\n--------------------------------------------------\n');
  console.log('🚀 2. Bắt đầu tiến trình cập nhật Tuyến Đường và Tra cứu chéo V-Tracking...');

  let tuyenDuongMemoryList = [];
  let routeDataMap = {};

  try {
    console.log(`📦 Đang tải file YCGH...`);
    const ycghBuffer = await downloadFileBuffer(drive, ID_YCGH);
    const ycghMapData = parseYcghToMap(ycghBuffer);

    console.log(`📦 Đang tải file Tuyến Đường...`);
    const routeBuffer = await downloadFileBuffer(drive, ID_TUYENDUONG);
    routeDataMap = parseRoutesToMap(routeBuffer, ycghMapData);

    console.log(`🛠️ Đang tải dữ liệu điều chỉnh từ 'TUYENDUONG-DIEUCHINH'...`);
    const dieuChinhMap = await fetchTuyenDuongDieuChinh();
    let adjustedCount = 0;

    Object.entries(routeDataMap).forEach(([maPhieu, routeItem]) => {
      const adjData = dieuChinhMap[maPhieu];
      if (adjData) {
        Object.assign(routeItem, adjData);

        const rawNgay = routeItem.batDauGiaoHang || routeItem.ketThucGiaoHang || routeItem.ngayxuatKho || "";
        if (rawNgay && rawNgay.includes("/")) {
          routeItem.ngayThangNam = rawNgay.split(" ")[0];
          const parts = routeItem.ngayThangNam.split("/");
          if (parts[1]) routeItem.thang = parseInt(parts[1], 10);
          if (parts[2]) routeItem.nam = parseInt(parts[2], 10);
        }
        adjustedCount++;
      }
    });
    console.log(`✅ Đã áp dụng điều chỉnh cho ${adjustedCount} chứng từ từ 'TUYENDUONG-DIEUCHINH'.`);

    tuyenDuongMemoryList = Object.entries(routeDataMap).map(([maPhieu, data]) => ({
      maPhieu,
      ...data
    }));

    const eligibleRoutes = tuyenDuongMemoryList.filter(isEligibleForVTracking);
    console.log(`📋 [Bộ nhớ tạm] Tổng ${tuyenDuongMemoryList.length} dòng Tuyến Đường; có ${eligibleRoutes.length} dòng đủ điều kiện tra cứu chéo V-Tracking.`);

    eligibleRoutes.sort((a, b) => {
      const parseDateStr = (dateStr) => {
        if (!dateStr || !dateStr.includes("/")) return "00000000";
        const parts = dateStr.split(" ")[0].split("/");
        return `${parts[2] || "0000"}${parts[1] || "00"}${parts[0] || "00"}`;
      };

      const dateA = parseDateStr(a.ngayThangNam);
      const dateB = parseDateStr(b.ngayThangNam);
      if (dateA !== dateB) return dateA.localeCompare(dateB);

      const timeA = a.ketThucGiaoHang ? a.ketThucGiaoHang.split(" ").pop() : "";
      const timeB = b.ketThucGiaoHang ? b.ketThucGiaoHang.split(" ").pop() : "";

      if (timeA && timeB) {
        return timeA.localeCompare(timeB);
      } else {
        return (a.kmKetThucGiaoHang || 0) - (b.kmKetThucGiaoHang || 0);
      }
    });

    const vtrackingCache = {};

    const routesByVehicleDate = {};
    eligibleRoutes.forEach((rt) => {
      if (!rt.phuongTien || !rt.ngayThangNam) return;
      const key = `${rt.phuongTien}_${rt.ngayThangNam}`;
      if (!routesByVehicleDate[key]) routesByVehicleDate[key] = [];
      routesByVehicleDate[key].push(rt);
    });

    for (const item of eligibleRoutes) {
      const thang = item.thang;
      if (!thang) continue;

      if (!vtrackingCache[thang]) {
        const vtFileId = ID_VTRACKING_MONTHS[thang];
        if (vtFileId) {
          try {
            console.log(`📦 Đang tải file V-Tracking Tháng ${thang}/2026 cho tra cứu chéo...`);
            const vtBuffer = await downloadFileBuffer(drive, vtFileId);
            vtrackingCache[thang] = parseVTrackingToMap(vtBuffer, thang);
          } catch (vtLoadErr) {
            console.error(`⚠️ Không thể tải V-Tracking tháng ${thang}:`, vtLoadErr.message);
            vtrackingCache[thang] = [];
          }
        } else {
          vtrackingCache[thang] = [];
        }
      }
    }

    Object.values(routesByVehicleDate).forEach((dayRoutes) => {
      const sample = dayRoutes[0];
      const thang = sample.thang;
      const bienSo = sample.phuongTien;
      const ngayTuongUng = sample.ngayThangNam;
      const vtrackingRows = vtrackingCache[thang] || [];

      const matchedVtForDay = vtrackingRows.filter(
        (vt) => vt.bienSo === bienSo && vt.ngayChuan === ngayTuongUng
      );

      if (matchedVtForDay.length === 0) {
        dayRoutes.forEach((rt) => {
          rt.chuyenVtracking = (rt.chuyen && rt.chuyen > 0) ? rt.chuyen : null;
        });
        return;
      }

      const sortedVt = [...matchedVtForDay].sort((a, b) =>
        a.thoiGianBatDauOnly.localeCompare(b.thoiGianBatDauOnly)
      );

      dayRoutes.forEach((rt) => {
        const ketThucGiao = rt.ketThucGiaoHang;
        if (!ketThucGiao) return;

        let foundChuyen = null;
        const timeKetThucGiao = ketThucGiao.includes(" ")
          ? ketThucGiao.split(" ").pop()
          : ketThucGiao;

        for (let j = sortedVt.length - 1; j >= 0; j--) {
          const vtRow = sortedVt[j];
          if (timeKetThucGiao > vtRow.thoiGianBatDauOnly) {
            foundChuyen = vtRow.chuyenVtracking;
            break;
          }
        }

        if (foundChuyen !== null) {
          rt.chuyenVtracking = foundChuyen;
        }
      });

      const assignedRoutes = dayRoutes.filter(
        (rt) => rt.chuyenVtracking !== null && rt.chuyenVtracking !== undefined
      );
      if (assignedRoutes.length === 0) return;

      dayRoutes.forEach((rt) => {
        if (rt.chuyenVtracking !== null && rt.chuyenVtracking !== undefined) return;
        if (rt.ketThucGiaoHang && rt.ketThucGiaoHang.trim() !== "") return;

        const kmStart = parseFloat(rt.kmBatDauGiaoHang) || 0;
        if (kmStart <= 0) return;

        let bestMatch = null;
        let minDiff = Infinity;

        assignedRoutes.forEach((cand) => {
          const candStart = parseFloat(cand.kmBatDauGiaoHang) || 0;
          const candEnd = parseFloat(cand.kmKetThucGiaoHang) || 0;

          if (candStart > 0) {
            const diffStart = Math.abs(kmStart - candStart);
            if (diffStart <= 2 && diffStart < minDiff) {
              minDiff = diffStart;
              bestMatch = cand;
            }
          }

          if (!bestMatch && candStart > 0 && candEnd >= candStart && kmStart >= candStart && kmStart <= candEnd) {
            bestMatch = cand;
          }
        });

        if (bestMatch) {
          rt.chuyenVtracking = bestMatch.chuyenVtracking;
        }
      });
    });

    // 1. TẠO CỘT ẢO `khachHang` VÀ `kmKhachVtracking` TRÊN V-TRACKING
    console.log(`🔗 Đang tiến hành tạo cột ảo 'khachHang' và 'kmKhachVtracking' trên bộ nhớ tạm V-Tracking...`);
    Object.keys(vtrackingCache).forEach((thang) => {
      const vtrackingRows = vtrackingCache[thang];

      const tripMap = {};
      vtrackingRows.forEach((vtRow, vtIdx) => {
        if (!vtRow.bienSo || !vtRow.ngayChuan || vtRow.chuyenVtracking === undefined) return;
        const tripKey = `${vtRow.bienSo}_${vtRow.ngayChuan}_${vtRow.chuyenVtracking}`;
        if (!tripMap[tripKey]) {
          tripMap[tripKey] = [];
        }
        tripMap[tripKey].push({ vtRow, vtIdx });
      });

      Object.keys(tripMap).forEach((tripKey) => {
        const tripItems = tripMap[tripKey];
        const [bienSo, ngayChuan, chuyen] = tripKey.split("_");
        const chuyenNum = parseInt(chuyen, 10);

        const matchedRoutes = eligibleRoutes.filter((rt) =>
          rt.phuongTien === bienSo &&
          rt.ngayThangNam === ngayChuan &&
          rt.chuyenVtracking === chuyenNum
        );

        if (matchedRoutes.length === 0) return;

        tripItems.forEach((itemObj) => {
          const vt = itemObj.vtRow;
          if (!vt.toaDoKetThuc || !vt.toaDoKetThuc.includes(",")) return;

          const vtCoords = vt.toaDoKetThuc.split(",");
          const latVT = parseFloat(vtCoords[0]);
          const lonVT = parseFloat(vtCoords[1]);
          if (isNaN(latVT) || isNaN(lonVT)) return;

          let matchedCustomer = "";
          for (let radius = 200; radius <= 1000; radius += 50) {
            for (const rt of matchedRoutes) {
              if (!rt.dinhVi || !rt.dinhVi.includes(",")) continue;
              const rtCoords = rt.dinhVi.split(",");
              const latRT = parseFloat(rtCoords[0]);
              const lonRT = parseFloat(rtCoords[1]);
              if (isNaN(latRT) || isNaN(lonRT)) continue;

              const distMeters = getDistanceFromLatLonInMeters(latVT, lonVT, latRT, lonRT);
              if (distMeters <= radius) {
                matchedCustomer = rt.doiTuong;
                break;
              }
            }
            if (matchedCustomer) break;
          }

          if (matchedCustomer) {
            vt.khachHang = matchedCustomer;
          }
        });

        let lastFoundCustomer = "";
        for (let i = tripItems.length - 1; i >= 0; i--) {
          const vt = tripItems[i].vtRow;
          if (vt.khachHang) {
            lastFoundCustomer = vt.khachHang;
          } else if (lastFoundCustomer) {
            vt.khachHang = lastFoundCustomer;
          }
        }
      });

      const customerGroupMap = {};
      vtrackingRows.forEach((vt) => {
        if (!vt.khachHang) return;
        const groupKey = `${vt.khachHang}_${vt.ngayChuan}_${vt.bienSo}_${vt.chuyenVtracking}`;
        if (!customerGroupMap[groupKey]) {
          customerGroupMap[groupKey] = [];
        }
        customerGroupMap[groupKey].push(vt);
      });

      Object.keys(customerGroupMap).forEach((groupKey) => {
        const groupItems = customerGroupMap[groupKey];
        let totalKmCustomer = 0;
        groupItems.forEach((vt) => {
          totalKmCustomer += (vt.quangDuong || 0);
        });

        const roundedKm = Number(totalKmCustomer.toFixed(2));
        groupItems.forEach((vt) => {
          vt.kmKhachVtracking = roundedKm;
        });
      });

      const tripCustomerKmMap = {};
      vtrackingRows.forEach((vt) => {
        if (!vt.bienSo || !vt.ngayChuan || vt.chuyenVtracking === undefined || !vt.khachHang) return;
        const tripKey = `${vt.bienSo}_${vt.ngayChuan}_${vt.chuyenVtracking}`;
        if (!tripCustomerKmMap[tripKey]) {
          tripCustomerKmMap[tripKey] = {};
        }
        tripCustomerKmMap[tripKey][vt.khachHang] = vt.kmKhachVtracking || 0;
      });

      Object.keys(tripMap).forEach((tripKey) => {
        const tripItems = tripMap[tripKey];
        const custKmObj = tripCustomerKmMap[tripKey] || {};
        const sumKmKhachInTrip = Object.values(custKmObj).reduce((acc, val) => acc + (parseFloat(val) || 0), 0);
        const kmDiRounded = Number(sumKmKhachInTrip.toFixed(2));

        tripItems.forEach((itemObj) => {
          const vt = itemObj.vtRow;
          const totalTripKm = parseFloat(vt.kmChuyenVtracking) || 0;
          const kmVeRounded = Number((totalTripKm - kmDiRounded).toFixed(2));
          vt.kmChuyenDiVtracking = kmDiRounded;
          vt.kmChuyenVeVtracking = kmVeRounded;
        });
      });
    });

    // 2. TRA CỨU CHÉO KM TỪ V-TRACKING VÀO TUYẾN ĐƯỜNG
    console.log(`📏 Đang tra cứu chéo chỉ số km từ V-Tracking sang Tuyến Đường...`);
    for (const item of eligibleRoutes) {
      const thang = item.thang;
      const bienSo = item.phuongTien;
      const ngayTuongUng = item.ngayThangNam;
      const chuyenNum = item.chuyenVtracking;

      if (!thang || !bienSo || !ngayTuongUng || chuyenNum === null || chuyenNum === undefined) continue;

      const vtrackingRows = vtrackingCache[thang];
      if (!vtrackingRows) continue;

      const matchedVt = vtrackingRows.find((vt) =>
        vt.bienSo === bienSo &&
        vt.ngayChuan === ngayTuongUng &&
        vt.chuyenVtracking === chuyenNum
      );

      if (matchedVt) {
        item.kmChuyenDiVtracking = matchedVt.kmChuyenDiVtracking || 0;
        item.kmChuyenVeVtracking = matchedVt.kmChuyenVeVtracking || 0;
        item.kmChuyenVtracking = matchedVt.kmChuyenVtracking || 0;
      }
    }

    // 🌟 3. TRA CỨU CHÉO NGƯỢC LẠI TỪ V-TRACKING VÀO TUYẾN ĐƯỜNG
    console.log(`⏱️ Đang tra cứu chéo thoiGianDau, thoiGianDi, kmKhachVtracking từ V-Tracking sang Tuyến Đường theo thứ tự ưu tiên...`);

    const tuyenDuongTripCustomerCoordMap = {};
    eligibleRoutes.forEach((rt) => {
      if (!rt.phuongTien || !rt.ngayThangNam || rt.chuyenVtracking === null || rt.chuyenVtracking === undefined || !rt.doiTuong) return;
      const coordKey = rt.dinhVi ? rt.dinhVi.trim() : "";
      const key = `${rt.phuongTien}_${rt.ngayThangNam}_${rt.chuyenVtracking}_${rt.doiTuong}_${coordKey}`;
      if (!tuyenDuongTripCustomerCoordMap[key]) {
        tuyenDuongTripCustomerCoordMap[key] = [];
      }
      tuyenDuongTripCustomerCoordMap[key].push(rt);
    });

    Object.keys(tuyenDuongTripCustomerCoordMap).forEach((key) => {
      const items = tuyenDuongTripCustomerCoordMap[key];
      const parts = key.split("_");
      const bienSo = parts[0];
      const ngayChuan = parts[1];
      const chuyenNum = parseInt(parts[2], 10);
      const doiTuong = parts[3];

      items.sort((a, b) => {
        const timeEndA = a.ketThucGiaoHang ? a.ketThucGiaoHang.split(" ").pop() : "99:99:99";
        const timeEndB = b.ketThucGiaoHang ? b.ketThucGiaoHang.split(" ").pop() : "99:99:99";
        if (timeEndA !== timeEndB) {
          return timeEndA.localeCompare(timeEndB);
        }

        const timeStartA = a.batDauGiaoHang ? a.batDauGiaoHang.split(" ").pop() : "99:99:99";
        const timeStartB = b.batDauGiaoHang ? b.batDauGiaoHang.split(" ").pop() : "99:99:99";
        if (timeStartA !== timeStartB) {
          return timeStartA.localeCompare(timeStartB);
        }

        const dateXuatA = a.ngayxuatKho || "";
        const dateXuatB = b.ngayxuatKho || "";
        return dateXuatB.localeCompare(dateXuatA);
      });

      const selectedRt = items[0];

      const thang = selectedRt.thang;
      const vtrackingRows = vtrackingCache[thang];
      let matchedVt = null;

      if (vtrackingRows) {
        matchedVt = vtrackingRows.find((vt) =>
          vt.bienSo === bienSo &&
          vt.ngayChuan === ngayChuan &&
          vt.chuyenVtracking === chuyenNum &&
          vt.khachHang === doiTuong
        );
      }

      if (matchedVt) {
        selectedRt.thoiGianDau = matchedVt.thoiGianDau || "00:00:00";
        selectedRt.thoiGianDi = matchedVt.thoiGianDi || "";
        selectedRt.kmKhachVtracking = matchedVt.kmKhachVtracking || 0;
      }

      for (let i = 1; i < items.length; i++) {
        items[i].thoiGianDau = "00:00:00";
        items[i].thoiGianDi = "";
        items[i].kmKhachVtracking = 0;
      }
    });

    // 3B. TÍNH BỔ SUNG kmChuyenDi, kmChuyenVe, kmChuyen, kmKhach CHO XE CÓ TRONG PHUONGTIEN
    console.log(`📏 Đang tải danh sách PHUONGTIEN để tính bổ sung km thực tế cho TUYENDUONG...`);
    const ptByBienSo = await fetchPhuongTienMap();
    const kmUpdatedCount = boSungKmThucTeChoTuyenDuong(tuyenDuongMemoryList, ptByBienSo);
    console.log(`✅ Đã bổ sung kmChuyenDi/kmChuyenVe/kmChuyen/kmKhach cho ${kmUpdatedCount} dòng TUYENDUONG.`);

    // 3C. TÍNH BỔ SUNG 10 CỘT PHÂN BỔ CHI PHÍ VẬN CHUYỂN (GIỐNG PDF PHANBO.js)
    console.log(`💰 Đang tải dữ liệu phụ trợ (COCAU-LUONG, NHIENLIEU, EPASS, BENCAUPHA) để tính chi phí phân bổ...`);
    const refDataPhanBo = await fetchDuLieuPhuTroPhanBo();
    const pbUpdatedCount = boSungChiPhiPhanBoChoTuyenDuong(tuyenDuongMemoryList, refDataPhanBo);
    console.log(`✅ Đã bổ sung 10 cột chi phí phân bổ cho ${pbUpdatedCount} dòng TUYENDUONG.`);

    console.log(`📡 Đang đẩy toàn bộ dữ liệu TUYENDUONG lên Firestore...`);
    let batch = db.batch();
    let count = 0;

    for (const item of tuyenDuongMemoryList) {
      const { maPhieu, ...dataToSave } = item;
      delete dataToSave.maPhieu;
      const docRef = db.collection('TUYENDUONG').doc(maPhieu);
      batch.set(docRef, dataToSave, { merge: true });
      count++;

      if (count % 400 === 0) {
        await batch.commit();
        batch = db.batch();
      }
    }
    if (count % 400 !== 0) {
      await batch.commit();
    }
    console.log(`🎉 HOÀN TẤT: Đã cập nhật thành công ${tuyenDuongMemoryList.length} chứng từ TUYENDUONG lên Firestore!`);

    const reportRows = generateKhachHangVungReport(routeDataMap);
    let reportBatch = db.batch();
    let reportCount = 0;

    for (const record of reportRows) {
      const rawId = `${record.doiTuong}_${record.vungTieuThu}_${record.htGiaoNhan}_${record.nganh}_${record.nam}`;
      const docId = rawId.replace(/[.#$\[\]\s]/g, "_");
      const docRef = db.collection('KHACHHANGVUNG').doc(docId);

      reportBatch.set(docRef, record, { merge: true });
      reportCount++;

      if (reportCount % 400 === 0) {
        await reportBatch.commit();
        reportBatch = db.batch();
      }
    }
    if (reportCount % 400 !== 0) {
      await reportBatch.commit();
    }
    console.log(`🎉 HOÀN TẤT: Đã gộp và đẩy thành công ${reportRows.length} dòng báo cáo lên 'KHACHHANGVUNG'!`);

    // 4. TẠO VÀ ĐẨY DỮ LIỆU PHANBOXE LÊN FIRESTORE
    console.log(`🚚 Đang tổng hợp và đẩy dữ liệu phân bổ xe lên 'PHANBOXE'...`);
    const phanBoRecords = generatePhanBoXeRecords(tuyenDuongMemoryList, [], []);
    let pbBatch = db.batch();
    let pbCount = 0;

    for (const pbRec of phanBoRecords) {
      const docRef = db.collection('PHANBOXE').doc(pbRec.IDPhanBo);
      pbBatch.set(docRef, pbRec, { merge: true });
      pbCount++;

      if (pbCount % 400 === 0) {
        await pbBatch.commit();
        pbBatch = db.batch();
      }
    }
    if (pbCount % 400 !== 0) {
      await pbBatch.commit();
    }
    console.log(`🎉 HOÀN TẤT: Đã cập nhật thành công ${phanBoRecords.length} dòng phân bổ lên 'PHANBOXE'!`);

    // 5. TẠO VÀ ĐẨY DỮ LIỆU CHIPHI-VANCHUYEN THEO THÁNG LÊN FIRESTORE (CHỈ LẤY XE TRONG PHUONGTIEN)
    console.log(`📊 Đang tổng hợp và đẩy dữ liệu chi phí vận chuyển theo tháng lên 'CHIPHI-VANCHUYEN'...`);
    const allowedVehiclesSet = new Set(
      (refDataPhanBo.ptList || [])
        .map((p) => chuanHoaBienSoChiphiVC(p?.bienSo || p?.id))
        .filter(Boolean)
    );

    const chiPhiCoDinhMap = await fetchChiPhiCoDinhMap(allowedVehiclesSet);
    const nhienLieuThangMap = buildNhienLieuThangMap(
      refDataPhanBo.nhienLieuList,
      allowedVehiclesSet
    );
    const chiPhiVanChuyenRecords = generateChiPhiVanChuyenTheoThang(
      tuyenDuongMemoryList,
      chiPhiCoDinhMap,
      allowedVehiclesSet,
      nhienLieuThangMap
    );

    let vcBatch = db.batch();
    let vcCount = 0;

    for (const rec of chiPhiVanChuyenRecords) {
      const { docId, ...dataToSave } = rec;
      const docRef = db.collection('CHIPHI-VANCHUYEN').doc(docId);
      vcBatch.set(docRef, dataToSave, { merge: true });
      vcCount++;

      if (vcCount % 400 === 0) {
        await vcBatch.commit();
        vcBatch = db.batch();
      }
    }
    if (vcCount % 400 !== 0) {
      await vcBatch.commit();
    }
    console.log(`🎉 HOÀN TẤT: Đã cập nhật thành công ${chiPhiVanChuyenRecords.length} dòng lên 'CHIPHI-VANCHUYEN'!`);
  } catch (err) {
    console.error(`❌ Lỗi đồng bộ Tuyến Đường:`, err);
    throw err;
  }
}

mainSync().catch((err) => {
  console.error('❌ Lỗi nghiêm trọng trong tiến trình đồng bộ:', err);
  process.exit(1);
});
