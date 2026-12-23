import { collection, getDocs, query, where } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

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
    loadingEl.innerHTML = `<i class="fa fa-spinner fa-spin"></i> Đang tải dữ liệu CHIPHI-VANCHUYEN...`;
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

  // Gom kmChuyen theo từng tháng, từng phương tiện để khử trùng giữa các ngành
  const mapKmThangXe = new Map();
  const xeChonChuan = xeChon !== "ALL" ? chuanHoaBienSo(xeChon) : "ALL";

  try {
    const qChiPhiVC = query(
      collection(db, "CHIPHI-VANCHUYEN"),
      where("nam", "==", Number(namCanLay))
    );
    const snap = await getDocs(qChiPhiVC);

    const docsHopLe = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const rawThang = Number(d.thang);
      if (!rawThang || rawThang < 1 || rawThang > 12) return;
      const bsChuan = chuanHoaBienSo(d.bienSo || d.bienKiemSoat || "");
      if (xeChonChuan !== "ALL" && bsChuan !== xeChonChuan) return;
      docsHopLe.push({ d, rawThang, bsChuan });
    });

    // Kiểm tra xem có document _ALL hay không (nếu không có thì fallback cộng Sơn + TBVS cho All)
    const coDocAll = docsHopLe.some(({ d }) => String(d.nganh || "").trim().toUpperCase() === "ALL");

    docsHopLe.forEach(({ d, rawThang, bsChuan }) => {
      const idx = rawThang - 1;
      const docNganhRaw = String(d.nganh || "").trim().toUpperCase();
      const docNganh = chuanHoaNganhVC(d.nganh || "All");
      const kmVal = Number(d.kmChuyen ?? 0) || 0;

      // Km theo từng tháng, từng phương tiện (ưu tiên doc ALL, tránh cộng trùng)
      if (bsChuan) {
        const keyXeThang = `${rawThang}_${bsChuan}`;
        const curKm = mapKmThangXe.get(keyXeThang);
        const isAllDoc = docNganhRaw === "ALL";
        if (!curKm || (isAllDoc && !curKm.isAll)) {
          mapKmThangXe.set(keyXeThang, { thang: rawThang, km: kmVal, isAll: isAllDoc });
        }
      }

      const khopNganh =
        nganhChon === "All"
          ? (coDocAll ? docNganhRaw === "ALL" : true)
          : docNganh === nganhChon;

      if (!khopNganh) return;

      thueXe[idx] += Number(d.thueXe ?? 0) || 0;
      luongTaiXe[idx] += Number(d.luongViTriPhuCapBHXH ?? 0) || 0;
      dangKiemBaoHiem[idx] += Number(d.dangKiemBaoHiem ?? 0) || 0;
      suaChuaXe[idx] += Number(d.baoTriSuaChua ?? 0) || 0;
      nhienLieu[idx] += Number(d.nhienLieu ?? 0) || 0;

      const phiBot = Number(d.phiCauDuong ?? 0) || 0;
      if (docNganh === "TBVS") phiCauDuongTBVS[idx] += phiBot;
      phiCauDuong[idx] += phiBot;

      // Lương km = luongKm + phiTinh
      luongKm[idx] += (Number(d.luongKm ?? 0) || 0) + (Number(d.phiTinh ?? 0) || 0);
      luongSanLuong[idx] += Number(d.luongSanLuong ?? 0) || 0;
      doanhThu[idx] += Number(d.tongDoanhThu ?? 0) || 0;
    });

    mapKmThangXe.forEach(({ thang, km: kmXeThang }) => {
      km[thang - 1] += kmXeThang;
    });

    if (nganhChon === "TBVS") {
      for (let i = 0; i < 12; i++) phiCauDuong[i] = phiCauDuongTBVS[i];
    }

    const tongKmPhuongTien = km.reduce((a, b) => a + b, 0);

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
      km,
      tongKmPhuongTien,
      nganhChon
    };

    cacheBaoCaoVC.set(cacheKey, ketQua);
    return ketQua;
  } catch (e) {
    console.error("Lỗi tải báo cáo vận chuyển từ CHIPHI-VANCHUYEN:", e);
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
    tongKm = kmTheoThang.reduce((a, b) => a + b, 0);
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
        plugins: { legend: { display: false }, tooltip: { enabled: false }, datalabels: { display: false } }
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
        if (nganhChon === "Sơn") pctSon = "100.0";
        else if (nganhChon === "TBVS") pctTbvs = "100.0";
        else if (tongNhomHaiNganh > 0) {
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
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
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
  const utter = new SpeechSynthesisUtterance(chuanHoaVanBanDocLoaVC(vanBanGoc));
  utter.lang = "vi-VN";
  utter.rate = 1.25;
  loaDangDocKeyVC = key;
  if (btnEl) {
    btnEl.innerHTML = `<i class="fa-solid fa-stop"></i>`;
    btnEl.style.background = "#fee2e2";
    btnEl.style.color = "#b91c1c";
    btnEl.title = "Dừng đọc";
  }
  utter.onend = () => { if (loaDangDocKeyVC === key) dungDocLoaVC(); };
  utter.onerror = () => { if (loaDangDocKeyVC === key) dungDocLoaVC(); };
  window.speechSynthesis.speak(utter);
}

function dangOBaoCaoVanChuyen() {
  const tabBaoCao = document.getElementById("bao-cao");
  const panelVc = document.getElementById("panelBaoCaoVC");
  if (!tabBaoCao || !panelVc) return false;
  return tabBaoCao.classList.contains("active") && window.getComputedStyle(panelVc).display !== "none";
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
  return {
    nam, thangChon, xeChon, nganhChon, tenXe,
    maTran: dlHienTai ? tongHopMaTranVC(dlHienTai) : null,
    maTranSon: dlSon ? tongHopMaTranVC(dlSon) : null,
    maTranTbvs: dlTbvs ? tongHopMaTranVC(dlTbvs) : null
  };
}

function tinhChiSoTheoKyVC(maTran, thangChon, kmQuyDoiRieng = null, tongDtThamChieu = null) {
  if (!maTran) return null;
  let tongCP = 0, tongBP = 0, tongDP = 0, tongDT = 0, tongKm = 0;
  if (thangChon === "ALL") {
    tongCP = maTran.tongTheoThang.reduce((a, b) => a + b, 0);
    tongBP = maTran.bienPhiTheoThang.reduce((a, b) => a + b, 0);
    tongDP = maTran.dinhPhiTheoThang.reduce((a, b) => a + b, 0);
    tongDT = maTran.doanhThu.reduce((a, b) => a + b, 0);
    tongKm = maTran.km.reduce((a, b) => a + b, 0);
  } else {
    const idx = Number(thangChon) - 1;
    tongCP = maTran.tongTheoThang[idx] || 0;
    tongBP = maTran.bienPhiTheoThang[idx] || 0;
    tongDP = maTran.dinhPhiTheoThang[idx] || 0;
    tongDT = maTran.doanhThu[idx] || 0;
    tongKm = maTran.km[idx] || 0;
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
    tongCP, tongBP, tongDP, tongDT, tongDtCoSo, tongKm, km1Chieu,
    pctBP, pctDP, donGiaTongKm, donGiaBpKm, donGiaDpKm,
    doanhThuKm, chenhLechDtKmVsCpKm, pctDT, pctTongDT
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
      for (const xeKey of dsXe.keys()) kiemTraThem(xeKey, "All");
    }
  }
  const batchSize = 3;
  for (let i = 0; i < danhSachCanTai.length; i += batchSize) {
    const batch = danhSachCanTai.slice(i, i + batchSize);
    await Promise.all(batch.map((it) => taiDuLieuBaoCaoVCTuServer(nam, it.x, false, it.ng)));
  }
}

function taoPhanTichSauDataVC() {
  const { nam, thangChon, nganhChon, xeChon, tenXe, maTran, maTranSon, maTranTbvs } = layThongTinBoLocVaMaTranVC();
  if (!maTran) return null;
  const ky = tinhChiSoTheoKyVC(maTran, thangChon);
  const { kmChia2Son, kmChia2Tbvs } = tinhKmChia2TheoNganhKy(ky.tongKm, thangChon, nganhChon, { son: maTranSon, tbvs: maTranTbvs }, ky.tongDT);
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
        const kyX = tinhChiSoTheoKyVC(tongHopMaTranVC(dlX), thangChon, null, ky.tongDT);
        if (kyX) chiTietTungXe.push({ xeKey: xKey, xeLabel: xLabel, ...kyX });
      }
    }
    chiTietTungXe.sort((a, b) => b.tongCP - a.tongCP);
  }
  return { nam, thangChon, nganhChon, xeChon, tenXe, ky, sonKy, tbvsKy, pctSon, pctTbvs, chenhLechSonTbvs, chiTietTungXe };
}

function taoDanhGiaLyThuyetVC(info) {
  const { ky, sonKy, tbvsKy, chenhLechSonTbvs, chiTietTungXe, xeChon, nganhChon } = info;
  const danhGia = { cauTrucPhi: [], donBayKmDt: [], soSanhNganh: [], tungXe: [] };
  if (ky.tongCP > 0) {
    if (ky.pctDP >= 45) danhGia.cauTrucPhi.push(`Định phí đang chiếm ${ky.pctDP.toFixed(1)}% tổng chi phí (mức khá cao).`);
    else if (ky.pctBP >= 65) danhGia.cauTrucPhi.push(`Biến phí đang chiếm ${ky.pctBP.toFixed(1)}% tổng chi phí (nhạy cảm với giá dầu, BOT và lương chuyến/km).`);
    else danhGia.cauTrucPhi.push(`Cơ cấu Định phí (${ky.pctDP.toFixed(1)}%) và Biến phí (${ky.pctBP.toFixed(1)}%) cân bằng tương đối.`);
  }
  if (ky.tongKm > 0 && ky.tongDT > 0) {
    const chenhSign = ky.chenhLechDtKmVsCpKm >= 0 ? "+" : "";
    const chenhText = `${chenhSign}${dinhDangDonGia(ky.chenhLechDtKmVsCpKm)}`;
    if (ky.doanhThuKm < ky.donGiaTongKm) danhGia.donBayKmDt.push(`Doanh thu/km (km/2) ${dinhDangDonGia(ky.doanhThuKm)} thấp hơn Tổng CP/km ${dinhDangDonGia(ky.donGiaTongKm)} (${chenhText}), CP/DT ${ky.pctDT.toFixed(1)}%.`);
    else danhGia.donBayKmDt.push(`Doanh thu/km (km/2) ${dinhDangDonGia(ky.doanhThuKm)} cao hơn Tổng CP/km ${dinhDangDonGia(ky.donGiaTongKm)} (${chenhText}), CP/DT ${ky.pctDT.toFixed(1)}%.`);
  }
  if (sonKy && tbvsKy && chenhLechSonTbvs !== 0) {
    const nganhNangHon = chenhLechSonTbvs > 0 ? "Sơn" : "TBVS";
    const nganhThapHon = nganhNangHon === "Sơn" ? "TBVS" : "Sơn";
    danhGia.soSanhNganh.push(`Ngành ${nganhNangHon} có tổng chi phí cao hơn ${nganhThapHon} ${dinhDangTienVND(Math.abs(chenhLechSonTbvs))}.`);
  }
  if (xeChon === "ALL" && nganhChon === "All" && Array.isArray(chiTietTungXe) && chiTietTungXe.length > 0) {
    const xeCoDuLieu = chiTietTungXe.filter((x) => x.tongCP > 0);
    const xeCpDtCao = [...xeCoDuLieu].filter((x) => x.tongDT > 0).sort((a, b) => b.pctDT - a.pctDT)[0];
    if (xeCpDtCao) danhGia.tungXe.push(`CP/DT cao nhất là xe ${xeCpDtCao.xeLabel} (${xeCpDtCao.pctDT.toFixed(1)}%).`);
  }
  return danhGia;
}

function taoDanhGiaDonNhoKhiXeNamKhongVC(info, bienLoiNhuanHang = 0.10) {
  const { ky, sonKy, tbvsKy, nganhChon } = info;
  const bpKmThamChieu = ky.donGiaBpKm > 0 ? ky.donGiaBpKm : (nganhChon === "Sơn" ? (sonKy?.donGiaBpKm || 0) : nganhChon === "TBVS" ? (tbvsKy?.donGiaBpKm || 0) : 0);
  const pctLaiHang = (bienLoiNhuanHang * 100).toFixed(0);
  const heSoHoaVon = bienLoiNhuanHang > 0 ? Math.round(1 / bienLoiNhuanHang) : 10;
  if (bpKmThamChieu <= 0) return { bpKmThamChieu: 0, lines: [`Doanh thu đơn hàng tối thiểu nên gấp ${heSoHoaVon} lần biến phí chuyến (biên lãi gộp ~${pctLaiHang}%).`] };
  const bp100Km = Math.round(bpKmThamChieu * 100);
  const dtHoaVon100Km = Math.round(bp100Km / bienLoiNhuanHang);
  return { bpKmThamChieu, lines: [`Biến phí/km tham chiếu ${dinhDangDonGia(bpKmThamChieu)}: chuyến 100km đi-về cần đơn hàng tối thiểu ~${dinhDangTienVND(dtHoaVon100Km)} để hòa vốn biến phí.`] };
}

function taoVanBanTomTatCopyVC() {
  const info = taoPhanTichSauDataVC();
  if (!info) return "";
  const { nam, thangChon, nganhChon, tenXe, ky, sonKy, tbvsKy, pctSon, pctTbvs, chenhLechSonTbvs } = info;
  const kyLabel = thangChon === "ALL" ? `Cả năm ${nam}` : `Tháng ${thangChon}/${nam}`;
  const soSanhNganhText = (sonKy && tbvsKy)
    ? `Sơn: ${dinhDangTienVND(sonKy.tongCP)} (${pctSon}%) vs TBVS: ${dinhDangTienVND(tbvsKy.tongCP)} (${pctTbvs}%) | Chênh lệch: ${chenhLechSonTbvs >= 0 ? "+" : ""}${dinhDangTienVND(chenhLechSonTbvs)}`
    : "Chưa có đủ dữ liệu so sánh Sơn và TBVS";
  return [
    `DỮ LIỆU BAOCAO-VANCHUYEN (CHIPHI-VANCHUYEN) - ${kyLabel} | Ngành: ${nganhChon} | Xe: ${tenXe}`,
    `- Tổng chi phí: ${dinhDangTienVND(ky.tongCP)} | Biến phí: ${dinhDangTienVND(ky.tongBP)} (${ky.pctBP.toFixed(1)}%) | Định phí: ${dinhDangTienVND(ky.tongDP)} (${ky.pctDP.toFixed(1)}%)`,
    `- Km: ${Math.round(ky.tongKm).toLocaleString("vi-VN")} km | Tổng CP/km: ${dinhDangDonGia(ky.donGiaTongKm)} | Doanh thu: ${dinhDangTienVND(ky.tongDT)} | CP/DT: ${ky.pctDT.toFixed(1)}%`,
    `- So sánh ngành: ${soSanhNganhText}`
  ].join("\n");
}

function taoBanPhanTichNhanhVC() {
  dungDocLoaVC();
  danhSachVanBanLoaVC.clear();
  const info = taoPhanTichSauDataVC();
  if (!info) return `<div style="color:#64748b;font-size:12px;">Chưa có dữ liệu. Vui lòng bấm <b>Tải</b> trước.</div>`;
  const { nam, thangChon, nganhChon, tenXe, ky, sonKy, tbvsKy, pctSon, pctTbvs, chenhLechSonTbvs } = info;
  const danhGia = taoDanhGiaLyThuyetVC(info);
  const donNho = taoDanhGiaDonNhoKhiXeNamKhongVC(info);
  const kyLabel = thangChon === "ALL" ? `Cả năm ${nam}` : `Tháng ${thangChon}/${nam}`;
  return `
    <div style="margin-bottom:8px;color:#475569;font-size:12px;">Kỳ: <b>${kyLabel}</b> · Ngành: <b>${nganhChon}</b> · Xe: <b>${tenXe}</b> · Tổng CP: <b>${dinhDangTienVND(ky.tongCP)}</b></div>
    <div style="font-size:12px;line-height:1.5;">
      <div>• Cấu trúc: ${danhGia.cauTrucPhi.join(" ") || "-"}</div>
      <div>• Đòn bẩy km/DT: ${danhGia.donBayKmDt.join(" ") || "-"}</div>
      <div>• So sánh ngành: ${sonKy && tbvsKy ? `Sơn ${dinhDangTienVND(sonKy.tongCP)} (${pctSon}%) vs TBVS ${dinhDangTienVND(tbvsKy.tongCP)} (${pctTbvs}%) — Chênh lệch ${dinhDangTienVND(Math.abs(chenhLechSonTbvs))}` : "-"}</div>
      <div>• Đơn nhỏ: ${donNho.lines.join(" ")}</div>
    </div>
  `;
}

async function saoChepVanBanTomTatVC(btnCopy) {
  const { nam, xeChon, nganhChon } = layThongTinBoLocVaMaTranVC();
  await damBaoDuLieuPhanTichVC(nam, xeChon, nganhChon);
  const text = taoVanBanTomTatCopyVC();
  if (!text) return;
  try {
    if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(text);
  } catch (_) {}
  if (btnCopy) {
    const oldHtml = btnCopy.innerHTML;
    btnCopy.innerHTML = `<i class="fa-solid fa-check"></i> Đã chép`;
    btnCopy.style.background = "#16a34a";
    setTimeout(() => { btnCopy.innerHTML = oldHtml; btnCopy.style.background = "#0284c7"; }, 1600);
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
    btn.style.cssText = "display:none;position:fixed;bottom:80px;right:18px;z-index:1050;padding:10px 14px;border:none;border-radius:999px;background:#0082C8;color:#fff;font-size:12.5px;font-weight:700;cursor:pointer;align-items:center;gap:6px;box-shadow:0 6px 18px rgba(0,130,200,0.35);";
    document.body.appendChild(btn);
  }
  let panel = document.getElementById("panelAiPhanTichVC");
  if (!panel) {
    panel = document.createElement("div");
    panel.id = "panelAiPhanTichVC";
    panel.style.cssText = "display:none;margin-top:14px;width:100%;box-sizing:border-box;background:#fff;border:1px solid #cbd5e1;border-radius:12px;padding:14px;color:#0f172a;font-size:12.5px;";
    panel.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;border-bottom:1px solid #e2e8f0;padding-bottom:8px;margin-bottom:10px;flex-wrap:wrap;">
        <strong style="color:#0082C8;">BẢNG PHÂN TÍCH SÂU — BAOCAO-VANCHUYEN</strong>
        <div style="display:flex;align-items:center;gap:6px;">
          <button id="btnCopyAiVC" type="button" style="border:none;background:#0284c7;color:#fff;padding:5px 10px;border-radius:6px;font-size:11.5px;font-weight:700;cursor:pointer;">Sao chép</button>
          <button id="btnDongAiVC" type="button" style="border:1px solid #cbd5e1;background:#f8fafc;color:#475569;padding:4px 9px;border-radius:6px;font-size:11.5px;font-weight:600;cursor:pointer;">Thu gọn</button>
        </div>
      </div>
      <div id="noiDungAiVC"></div>
    `;
  }
  if (panelVc) {
    if (bangWrap && bangWrap.parentNode === panelVc) {
      if (panel.parentNode !== panelVc || panel.previousElementSibling !== bangWrap) bangWrap.insertAdjacentElement("afterend", panel);
    } else if (panel.parentNode !== panelVc) {
      panelVc.appendChild(panel);
    }
  }
  const btn = document.getElementById("btnAiPhanTichVC");
  const btnCopy = document.getElementById("btnCopyAiVC");
  const btnDong = document.getElementById("btnDongAiVC");
  if (btn && !btn.dataset.boundAiVc) {
    btn.dataset.boundAiVc = "1";
    btn.addEventListener("click", async () => {
      if (!dangOBaoCaoVanChuyen()) { capNhatHienThiNutAiVC(); return; }
      const isOpen = panel.style.display === "block";
      if (isOpen) { dungDocLoaVC(); panel.style.display = "none"; return; }
      const noiDungEl = document.getElementById("noiDungAiVC");
      if (noiDungEl) noiDungEl.innerHTML = `<div style="color:#64748b;font-size:12px;">Đang tính toán...</div>`;
      panel.style.display = "block";
      const { nam, xeChon, nganhChon } = layThongTinBoLocVaMaTranVC();
      await damBaoDuLieuPhanTichVC(nam, xeChon, nganhChon);
      if (noiDungEl) noiDungEl.innerHTML = taoBanPhanTichNhanhVC();
    });
  }
  if (btnCopy && !btnCopy.dataset.boundCopyVc) {
    btnCopy.dataset.boundCopyVc = "1";
    btnCopy.addEventListener("click", () => saoChepVanBanTomTatVC(btnCopy));
  }
  if (btnDong && !btnDong.dataset.boundCloseVc) {
    btnDong.dataset.boundCloseVc = "1";
    btnDong.addEventListener("click", () => { dungDocLoaVC(); panel.style.display = "none"; });
  }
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
