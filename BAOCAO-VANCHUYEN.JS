import { collection, getDocs, query, where, getAggregateFromServer, sum } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const db = window.db;
let cacheDanhSachXe = null;
const cacheBaoCaoVC = new Map();
const chartInstances = { trend: null, pie: null, bar4: null };

let daKhoiTaoSuKienVC = false;
let excelJsLoadingPromise = null;
let nganhHienTai = chuanHoaNganhVC(window.nganhHienTai || "All");
window.nganhHienTai = nganhHienTai;

let loaDangDocKeyVC = null;
const danhSachVanBanLoaVC = new Map();

const LABELS_12_THANG = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"];
const EXCEL_HEADERS = ["HẠNG MỤC CHI PHÍ", "T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8", "T9", "T10", "T11", "T12", "TỔNG CỘNG", "TỶ TRỌNG"];

function escapeHtml(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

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

function dinhDangPct(tu, mau, digits = 1) {
  const m = Number(mau) || 0;
  if (m <= 0) return (0).toFixed(digits);
  return ((Number(tu) || 0) / m * 100).toFixed(digits);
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
    return rounded1 === 0 ? "-" : rounded1.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }
  const val = Math.round(trieu);
  return val === 0 ? "-" : val.toLocaleString("vi-VN", { maximumFractionDigits: 0 });
}

function tinhTongMang12(arr12) {
  if (!Array.isArray(arr12)) return 0;
  return arr12.reduce((acc, v) => acc + (Number(v) || 0), 0);
}

function tinhTongTheoKy(arr12, thangChon) {
  if (!Array.isArray(arr12)) return 0;
  if (thangChon === "ALL") return tinhTongMang12(arr12);
  return Number(arr12[Number(thangChon) - 1] || 0);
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

function buildDieuKienLoc(nam, thang, bienSoGoc, fieldXe = "bienSo", nganhChon = null) {
  const conds = [where("nam", "==", Number(nam))];
  if (typeof thang === "number") conds.push(where("thang", "==", thang));
  if (nganhChon && nganhChon !== "All") conds.push(where("nganh", "==", nganhChon));
  if (bienSoGoc && fieldXe) conds.push(where(fieldXe, "==", bienSoGoc));
  return conds;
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

  const arrays = {
    nhienLieu: Array(12).fill(0),
    phiCauDuong: Array(12).fill(0),
    phiCauDuongTBVS: Array(12).fill(0),
    thueXe: Array(12).fill(0),
    luongTaiXe: Array(12).fill(0),
    dangKiemBaoHiem: Array(12).fill(0),
    suaChuaXe: Array(12).fill(0),
    luongKm: Array(12).fill(0),
    luongSanLuong: Array(12).fill(0),
    doanhThu: Array(12).fill(0),
    km: Array(12).fill(0)
  };
  let tongKmPhuongTien = 0;
  const bienSoGoc = xeChon !== "ALL" ? cacheDanhSachXe?.get(xeChon) : null;

  try {
    const promAgg = [];
    for (let thang = 1; thang <= 12; thang++) {
      const idx = thang - 1;
      if (nganhChon === "All") {
        const qNL = query(collection(db, "NHIENLIEU"), ...buildDieuKienLoc(namCanLay, thang, bienSoGoc, "bienSo"));
        promAgg.push(
          getAggregateFromServer(qNL, { tong: sum("soTien") }).then((s) => {
            arrays.nhienLieu[idx] += s.data().tong || 0;
          })
        );
      }

      if (nganhChon !== "TBVS") {
        const qEpass = query(collection(db, "EPASS"), ...buildDieuKienLoc(namCanLay, thang, bienSoGoc, "bienSo"));
        const qBcp = query(collection(db, "BENCAUPHA"), ...buildDieuKienLoc(namCanLay, thang, bienSoGoc, "bienSo"));
        promAgg.push(
          getAggregateFromServer(qEpass, { tong: sum("soTien") }).then((s) => {
            arrays.phiCauDuong[idx] += s.data().tong || 0;
          }),
          getAggregateFromServer(qBcp, { tong: sum("soTien") }).then((s) => {
            arrays.phiCauDuong[idx] += s.data().tong || 0;
          })
        );
      }

      const qTuyen = query(
        collection(db, "TUYENDUONG"),
        ...buildDieuKienLoc(namCanLay, thang, bienSoGoc, "bienSo", nganhChon)
      );
      promAgg.push(
        getAggregateFromServer(qTuyen, { tongDT: sum("thanhTien"), tongKm: sum("kmKhachVtracking") }).then((s) => {
          arrays.doanhThu[idx] += s.data().tongDT || 0;
          arrays.km[idx] += s.data().tongKm || 0;
        })
      );
    }

    const qChiPhi = query(collection(db, "CHIPHI"), ...buildDieuKienLoc(namCanLay, null, bienSoGoc, "phuongTien"));
    const promChiPhi = getDocs(qChiPhi).then((snapChiPhi) => {
      snapChiPhi.forEach((docSnap) => {
        const d = docSnap.data();
        const rawThang = Number(d.thang);
        if (!rawThang || rawThang < 1 || rawThang > 12) return;
        const idx = rawThang - 1;
        const hm = String(d.hangMuc || d.noiDung || "").trim().toLowerCase();

        if (hm === "bot") {
          arrays.phiCauDuongTBVS[idx] += Number(d.tienTBVS ?? 0);
          return;
        }
        if (hm === "nhiên liệu") {
          if (nganhChon === "Sơn") arrays.nhienLieu[idx] += Number(d.tienSon ?? 0);
          else if (nganhChon === "TBVS") arrays.nhienLieu[idx] += Number(d.tienTBVS ?? 0);
          return;
        }

        const tien = layTienChiPhiTheoNganh(d, nganhChon);
        if (tien === 0) return;

        if (hm === "thuê xe") arrays.thueXe[idx] += tien;
        else if (hm === "lương vị trí, phụ cấp tx" || hm === "trích bh, cđ: tx") arrays.luongTaiXe[idx] += tien;
        else if (hm === "đăng kiểm" || hm === "bảo hiểm xe") arrays.dangKiemBaoHiem[idx] += tien;
        else if (hm === "bảo trì, bảo dưỡng xe" || hm === "giám sát hành trình") arrays.suaChuaXe[idx] += tien;
        else if (hm === "lương km tài xế") arrays.luongKm[idx] += tien;
        else if (hm === "lương sản lượng tài xế") arrays.luongSanLuong[idx] += tien;
      });
    });

    const qPT = query(collection(db, "PHUONGTIEN"), ...buildDieuKienLoc(namCanLay, null, bienSoGoc, "bienSo"));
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
      arrays.phiCauDuong = [...arrays.phiCauDuongTBVS];
    } else if (nganhChon === "Sơn") {
      for (let i = 0; i < 12; i++) {
        arrays.phiCauDuong[i] = arrays.phiCauDuong[i] - arrays.phiCauDuongTBVS[i];
      }
    }

    const ketQua = {
      ...arrays,
      tongKmPhuongTien,
      nganhChon
    };
    cacheBaoCaoVC.set(cacheKey, ketQua);
    return ketQua;
  } catch (e) {
    console.error("Lỗi tải báo cáo vận chuyển server:", e);
    if (loadingEl) {
      loadingEl.style.display = "block";
      const linkMatch = e.message?.match(/https:\/\/console\.firebase\.google\.com[^\s]*/)?.[0];
      if (linkMatch) {
        loadingEl.innerHTML = `<span style="color:#b91c1c;"><b>Thiếu Composite Index:</b> Vui lòng <a href="${escapeHtml(linkMatch)}" target="_blank" rel="noopener noreferrer" style="text-decoration:underline;font-weight:bold;color:#b91c1c;">nhấp vào đây để tạo Index tự động</a> trên Firebase Console.</span>`;
      } else {
        loadingEl.innerHTML = `<span style="color:#b91c1c;">Lỗi: ${escapeHtml(e.message)}</span>`;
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
  const byKey = {};

  danhMuc.forEach((c) => {
    byKey[c.key] = c.thang;
    for (let i = 0; i < 12; i++) {
      const val = Number(c.thang?.[i]) || 0;
      tongTheoThang[i] += val;
      if (c.loai === "BIEN_PHI") bienPhiTheoThang[i] += val;
      else dinhPhiTheoThang[i] += val;
    }
  });

  return {
    danhMuc,
    byKey,
    tongTheoThang,
    bienPhiTheoThang,
    dinhPhiTheoThang,
    doanhThu: duLieuNam.doanhThu,
    km: duLieuNam.km,
    tongKmPhuongTien: duLieuNam.tongKmPhuongTien || 0
  };
}

function layBaNhomTheoKy(nguon, thangChon) {
  const getSum = (arr) => tinhTongTheoKy(arr, thangChon);
  const src = nguon?.byKey || nguon || {};
  return [
    getSum(src.nhienLieu) + getSum(src.phiCauDuong),
    getSum(src.luongTaiXe) + getSum(src.luongKm) + getSum(src.luongSanLuong),
    getSum(src.thueXe) + getSum(src.dangKiemBaoHiem) + getSum(src.suaChuaXe)
  ];
}

function layBonNhomTheoKy(nguon, thangChon) {
  const getSum = (arr) => tinhTongTheoKy(arr, thangChon);
  const src = nguon?.byKey || nguon || {};
  return [
    getSum(src.thueXe) + getSum(src.luongTaiXe) + getSum(src.dangKiemBaoHiem) + getSum(src.suaChuaXe),
    getSum(src.nhienLieu) + getSum(src.phiCauDuong),
    getSum(src.luongKm),
    getSum(src.luongSanLuong)
  ];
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
  const kmChia2 = (Number(tongKm) || 0) / 2;
  const dtSonVal = duLieuBaNganh?.son ? tinhTongTheoKy(duLieuBaNganh.son.doanhThu, thangChon) : (nganhDangXem === "Sơn" ? tongDT : 0);
  const kmTuyenSon = duLieuBaNganh?.son ? tinhTongTheoKy(duLieuBaNganh.son.km, thangChon) : 0;
  const dtTbvsVal = duLieuBaNganh?.tbvs ? tinhTongTheoKy(duLieuBaNganh.tbvs.doanhThu, thangChon) : (nganhDangXem === "TBVS" ? tongDT : 0);
  const kmTuyenTbvs = duLieuBaNganh?.tbvs ? tinhTongTheoKy(duLieuBaNganh.tbvs.km, thangChon) : 0;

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

function capNhatBieuDoTrend(thangChon, nganhChon, tongTheoThang, duLieuBaNganh) {
  const arrTongSon = duLieuBaNganh?.son?.tongTheoThang || Array(12).fill(0);
  const arrTongTbvs = duLieuBaNganh?.tbvs?.tongTheoThang || Array(12).fill(0);
  const arrTongAll = duLieuBaNganh?.all?.tongTheoThang || tongTheoThang;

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
      ctx.textBaseline = "middle";

      for (let i = 0; i < 12; i++) {
        const xPos = x.getPixelForValue(i);
        const valAll = Number(dataAllHienThi[i] || 0);
        const valSon = Number(dataSonHienThi[i] || 0);
        const valTbvs = Number(dataTbvsHienThi[i] || 0);
        const yTop = Math.min(y.getPixelForValue(valAll), y.getPixelForValue(valSon), y.getPixelForValue(valTbvs));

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
        } else if (nganhChon === "Sơn" && valSon > 0) {
          ctx.fillStyle = "#3498db";
          ctx.fillText(Math.round(valSon).toLocaleString("vi-VN"), xPos, y.getPixelForValue(valSon) - 12);
        } else if (nganhChon === "TBVS" && valTbvs > 0) {
          ctx.fillStyle = "#e74c3c";
          ctx.fillText(Math.round(valTbvs).toLocaleString("vi-VN"), xPos, y.getPixelForValue(valTbvs) - 12);
        }

        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 8.5px Arial, sans-serif";
        if (nganhChon === "All") {
          const pctSon = valAll > 0 ? Math.round((valSon / valAll) * 100) : 0;
          const pctTbvs = valAll > 0 ? 100 - pctSon : 0;
          const yTopTbvs = y.getPixelForValue(valTbvs);
          if (valTbvs > 0 && bottomY - yTopTbvs >= 14) {
            ctx.fillText(`${pctTbvs}%`, xPos, yTopTbvs + (bottomY - yTopTbvs) / 2);
          }
          const yTopSon = y.getPixelForValue(valSon);
          if (valSon >= valTbvs) {
            const visibleH = yTopTbvs - yTopSon;
            if (valSon > 0 && visibleH >= 14) ctx.fillText(`${pctSon}%`, xPos, yTopSon + visibleH / 2);
          } else if (bottomY - yTopSon >= 14) {
            ctx.fillText(`${pctSon}%`, xPos, yTopSon + 8);
          }
        } else if (nganhChon === "Sơn") {
          const pctSon = arrTongAll[i] > 0 ? Math.round((arrTongSon[i] / arrTongAll[i]) * 100) : 0;
          const yTopSon = y.getPixelForValue(valSon);
          if (valSon > 0 && bottomY - yTopSon >= 14) ctx.fillText(`${pctSon}%`, xPos, yTopSon + (bottomY - yTopSon) / 2);
        } else if (nganhChon === "TBVS") {
          const pctTbvs = arrTongAll[i] > 0 ? Math.round((arrTongTbvs[i] / arrTongAll[i]) * 100) : 0;
          const yTopTbvs = y.getPixelForValue(valTbvs);
          if (valTbvs > 0 && bottomY - yTopTbvs >= 14) ctx.fillText(`${pctTbvs}%`, xPos, yTopTbvs + (bottomY - yTopTbvs) / 2);
        }
      }
      ctx.restore();
    }
  };

  const canvasTrend = document.getElementById("chartBcVcTrend");
  const ctxTrend = canvasTrend?.getContext("2d");
  if (ctxTrend) {
    if (chartInstances.trend) chartInstances.trend.destroy();
    chartInstances.trend = new Chart(ctxTrend, {
      type: "bar",
      data: {
        labels: LABELS_12_THANG,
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

  if (canvasTrend?.parentElement) {
    let noteEl = document.getElementById("ghiChuPctChartBcVcTrend");
    if (!noteEl) {
      noteEl = document.createElement("div");
      noteEl.id = "ghiChuPctChartBcVcTrend";
      canvasTrend.parentElement.insertAdjacentElement("afterend", noteEl);
    }
    const sumTongKy = thangChon === "ALL" ? tinhTongMang12(arrTongAll) : (arrTongAll[Number(thangChon) - 1] || 0);
    const sumSonKy = thangChon === "ALL" ? tinhTongMang12(arrTongSon) : (arrTongSon[Number(thangChon) - 1] || 0);
    const textKyNote = thangChon === "ALL" ? "Cả năm" : `Tháng ${thangChon}`;
    const pctSonNum = sumTongKy > 0 ? (sumSonKy / sumTongKy) * 100 : 0;
    const pctTbvsNum = sumTongKy > 0 ? Math.max(0, 100 - pctSonNum) : 0;
    const pctSonKy = pctSonNum.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const pctTbvsKy = pctTbvsNum.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    noteEl.style.cssText = "margin-top: 6px; font-size: 11.5px; color: #475569; display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 14px; text-align: center;";
    noteEl.innerHTML = `<span style="display:inline-flex;align-items:center;gap:5px;"><span style="display:inline-block;width:9px;height:9px;background:#f1c40f;border-radius:2px;"></span>Tổng</span><span style="display:inline-flex;align-items:center;gap:5px;"><span style="display:inline-block;width:9px;height:9px;background:#3498db;border-radius:2px;"></span>Sơn (${escapeHtml(textKyNote)}: ${pctSonKy}%)</span><span style="display:inline-flex;align-items:center;gap:5px;"><span style="display:inline-block;width:9px;height:9px;background:#e74c3c;border-radius:2px;"></span>TBVS (${escapeHtml(textKyNote)}: ${pctTbvsKy}%)</span>`;
  }
}

function capNhatBieuDoPie(thangChon, nganhChon, maTran, duLieuBaNganh) {
  const titlePie = document.getElementById("titleChartBcVcPie");
  if (titlePie) {
    titlePie.textContent = thangChon === "ALL" ? "Cơ cấu 3 nhóm (Cả năm)" : `Cơ cấu 3 nhóm (Tháng ${thangChon})`;
  }

  const pieValues = layBaNhomTheoKy(maTran, thangChon);
  let pieSonValues = [0, 0, 0];
  let pieTbvsValues = [0, 0, 0];
  if (duLieuBaNganh?.son && duLieuBaNganh?.tbvs) {
    pieSonValues = layBaNhomTheoKy(duLieuBaNganh.son, thangChon);
    pieTbvsValues = layBaNhomTheoKy(duLieuBaNganh.tbvs, thangChon);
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
      if (!meta?.data) return;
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
        const tongHai = valSon + valTbvs;

        let pctSon = "0.0";
        let pctTbvs = "0.0";
        if (nganhChon === "Sơn") {
          pctSon = "100.0";
        } else if (nganhChon === "TBVS") {
          pctTbvs = "100.0";
        } else if (tongHai > 0) {
          const pS = (valSon / tongHai) * 100;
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
    if (chartInstances.pie) chartInstances.pie.destroy();
    chartInstances.pie = new Chart(ctxPie, {
      type: "pie",
      data: {
        labels: ["Nhiên liệu / BOT", "Nhân Sự", "Xe"],
        datasets: [{ data: pieValues, backgroundColor: ["#3498db", "#e74c3c", "#f1c40f"], borderColor: "#ffffff", borderWidth: 2 }]
      },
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
}

function capNhatBieuDoBar4(thangChon, nganhChon, tongCP, tongDT, maTran, duLieuBaNganh) {
  const titleBar4 = document.getElementById("titleChartBcVcBar4");
  if (titleBar4) {
    titleBar4.textContent = thangChon === "ALL" ? "Cơ cấu 4 nhóm & Tỷ trọng ngành (Cả năm)" : `Cơ cấu 4 nhóm & Tỷ trọng ngành (Tháng ${thangChon})`;
  }

  const bar4Labels = ["Định phí", "Dầu / BOT", "Lương km", "Lương SL"];
  const bar4TongAll = layBonNhomTheoKy(maTran, thangChon);
  let bar4SonValues = [0, 0, 0, 0];
  let bar4TbvsValues = [0, 0, 0, 0];

  if (duLieuBaNganh?.son && duLieuBaNganh?.tbvs && nganhChon === "All") {
    bar4SonValues = layBonNhomTheoKy(duLieuBaNganh.son, thangChon);
    bar4TbvsValues = layBonNhomTheoKy(duLieuBaNganh.tbvs, thangChon);
  } else if (nganhChon === "Sơn") {
    bar4SonValues = [...bar4TongAll];
  } else if (nganhChon === "TBVS") {
    bar4TbvsValues = [...bar4TongAll];
  }

  const mauSoTongPhi = tongCP > 0 ? tongCP : bar4TongAll.reduce((a, b) => a + b, 0);
  const canvasBar4 = document.getElementById("chartBcVcBar4");
  const ctxBar4 = canvasBar4?.getContext("2d");

  if (ctxBar4 && canvasBar4) {
    if (chartInstances.bar4) chartInstances.bar4.destroy();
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

        const nhomPctList = bar4TongAll.map((v) => (mauSoTongPhi > 0 ? Math.max(0, Number(v) || 0) / mauSoTongPhi : 0));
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

        if (hoverHitBar4?.coLabelAn) {
          const hit = hoverHitBar4;
          const showSon = hit.pctSonStr !== "0.0%";
          const showTbvs = hit.pctTbvsStr !== "0.0%";
          ctx.font = "bold 11px Roboto, Arial, sans-serif";
          const padX = 8;
          const gapPill = 6;
          const pillH = 22;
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
      hoverHitBar4 = hit ? { ...hit, mx, my } : null;
      canvasBar4.style.cursor = hit ? "pointer" : "default";
      chartInstances.bar4?.draw();
    };

    canvasBar4.onmouseleave = () => {
      hoverHitBar4 = null;
      canvasBar4.style.cursor = "default";
      chartInstances.bar4?.draw();
    };

    chartInstances.bar4 = new Chart(ctxBar4, {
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
  }

  if (canvasBar4?.parentElement) {
    let noteBar4El = document.getElementById("ghiChuChartBcVcBar4");
    if (!noteBar4El) {
      noteBar4El = document.createElement("div");
      noteBar4El.id = "ghiChuChartBcVcBar4";
      canvasBar4.parentElement.insertAdjacentElement("afterend", noteBar4El);
    }
    const tongSonBar4 = bar4SonValues.reduce((a, b) => a + (Number(b) || 0), 0);
    const tongTbvsBar4 = bar4TbvsValues.reduce((a, b) => a + (Number(b) || 0), 0);
    const dtSonKy = duLieuBaNganh?.son ? tinhTongTheoKy(duLieuBaNganh.son.doanhThu, thangChon) : (nganhChon === "Sơn" ? tongDT : 0);
    const dtTbvsKy = duLieuBaNganh?.tbvs ? tinhTongTheoKy(duLieuBaNganh.tbvs.doanhThu, thangChon) : (nganhChon === "TBVS" ? tongDT : 0);

    noteBar4El.style.cssText = "margin-top: 6px; font-size: 11.5px; color: #475569; display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 14px;";
    noteBar4El.innerHTML = `<span style="display:inline-flex;align-items:center;gap:5px;"><span style="display:inline-block;width:9px;height:9px;background:#3498db;border-radius:2px;"></span><b>Sơn</b>: ${escapeHtml(dinhDangTienTrieu(tongSonBar4))} chiếm ${dinhDangPct(tongSonBar4, dtSonKy)}% DT (${escapeHtml(dinhDangTienTrieu(dtSonKy))})</span><span style="display:inline-flex;align-items:center;gap:5px;"><span style="display:inline-block;width:9px;height:9px;background:#e74c3c;border-radius:2px;"></span><b>TBVS</b>: ${escapeHtml(dinhDangTienTrieu(tongTbvsBar4))} chiếm ${dinhDangPct(tongTbvsBar4, dtTbvsKy)}% DT (${escapeHtml(dinhDangTienTrieu(dtTbvsKy))})</span>`;
  }
}

function renderGiaoDienBaoCaoVC(duLieuNam, duLieuBaNganh = null) {
  const thangChon = document.getElementById("bcVcThang")?.value || "ALL";
  const maTran = tongHopMaTranVC(duLieuNam);
  const { danhMuc, tongTheoThang, bienPhiTheoThang, dinhPhiTheoThang, doanhThu: dtTheoThang, km: kmTheoThang } = maTran;

  let tongCP = 0, tongBP = 0, tongDP = 0, tongDT = 0, tongKm = 0;
  if (thangChon === "ALL") {
    tongCP = tinhTongMang12(tongTheoThang);
    tongBP = tinhTongMang12(bienPhiTheoThang);
    tongDP = tinhTongMang12(dinhPhiTheoThang);
    tongDT = tinhTongMang12(dtTheoThang);
    tongKm = duLieuNam.tongKmPhuongTien || 0;
  } else {
    const idx = Number(thangChon) - 1;
    tongCP = tongTheoThang[idx] || 0;
    tongBP = bienPhiTheoThang[idx] || 0;
    tongDP = dinhPhiTheoThang[idx] || 0;
    tongDT = dtTheoThang[idx] || 0;
    tongKm = kmTheoThang[idx] || 0;
  }

  const tyLeDT = dinhDangPct(tongCP, tongDT);
  const pctBpTongPhi = dinhDangPct(tongBP, tongCP);
  const pctBpDt = dinhDangPct(tongBP, tongDT);
  const pctDpTongPhi = dinhDangPct(tongDP, tongCP);
  const pctDpDt = dinhDangPct(tongDP, tongDT);

  const setText = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };
  const setHtml = (id, html) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = html;
  };

  setText("bcVcKpiTong", dinhDangTienVND(tongCP));
  setText("bcVcKpiTongSub", `Chiếm ${tyLeDT}% doanh thu (${dinhDangTienVND(tongDT)})`);
  setText("bcVcKpiBienPhi", dinhDangTienVND(tongBP));
  setHtml("bcVcKpiBienPhiSub", `<strong style="font-weight:700;">Biến phí/∑ phí:</strong> ${pctBpTongPhi}% <strong style="font-weight:700;">Biến phí/DT:</strong> ${pctBpDt}%`);
  setText("bcVcKpiDinhPhi", dinhDangTienVND(tongDP));
  setHtml("bcVcKpiDinhPhiSub", `<strong style="font-weight:700;">Định phí/∑ phí:</strong> ${pctDpTongPhi}% <strong style="font-weight:700;">Định phí/DT:</strong> ${pctDpDt}%`);

  const donGiaKm = tongKm > 0 ? Math.round(tongCP / tongKm).toLocaleString("vi-VN") : "0";
  const donGiaDpKm = tongKm > 0 ? Math.round(tongDP / tongKm).toLocaleString("vi-VN") : "0";
  const donGiaBpKm = tongKm > 0 ? Math.round(tongBP / tongKm).toLocaleString("vi-VN") : "0";
  const elTyLeDT = document.getElementById("bcVcKpiTyLeDT");
  const subFontSize = elTyLeDT ? window.getComputedStyle(elTyLeDT).fontSize : "12px";

  setHtml("bcVcKpiDonGia", `<strong style="font-weight:700;">${donGiaKm} đ/km</strong> <span style="font-weight:400;font-size:${subFontSize};">(${Math.round(tongKm).toLocaleString("vi-VN")} km)</span>`);
  setHtml("bcVcKpiTyLeDT", `<strong style="font-weight:700;">Định phí:</strong> ${donGiaDpKm}đ/km <strong style="font-weight:700;">Biến phí:</strong> ${donGiaBpKm}đ/km`);

  const khungTyLe = damBaoKhungTyLeCpDtVC();
  if (khungTyLe) {
    const nganhDangXem = duLieuNam.nganhChon || chuanHoaNganhVC(nganhHienTai);
    const cpSonVal = duLieuBaNganh?.son ? tinhTongTheoKy(duLieuBaNganh.son.tongTheoThang, thangChon) : (nganhDangXem === "Sơn" ? tongCP : 0);
    const dtSonVal = duLieuBaNganh?.son ? tinhTongTheoKy(duLieuBaNganh.son.doanhThu, thangChon) : (nganhDangXem === "Sơn" ? tongDT : 0);
    const cpTbvsVal = duLieuBaNganh?.tbvs ? tinhTongTheoKy(duLieuBaNganh.tbvs.tongTheoThang, thangChon) : (nganhDangXem === "TBVS" ? tongCP : 0);
    const dtTbvsVal = duLieuBaNganh?.tbvs ? tinhTongTheoKy(duLieuBaNganh.tbvs.doanhThu, thangChon) : (nganhDangXem === "TBVS" ? tongDT : 0);

    if (khungTyLe.elVal) {
      khungTyLe.elVal.innerHTML = `<strong style="font-weight:700;">${tyLeDT}%</strong> <span style="font-weight:400;font-size:${subFontSize};">(${dinhDangTienTrieu(tongDT)})</span>`;
    }
    if (khungTyLe.elSub) {
      khungTyLe.elSub.innerHTML = `<strong style="font-weight:700;">Sơn:</strong> ${dinhDangPct(cpSonVal, dtSonVal)}% (${dinhDangTienTrieu(dtSonVal)}) <strong style="font-weight:700;">TBVS:</strong> ${dinhDangPct(cpTbvsVal, dtTbvsVal)}% (${dinhDangTienTrieu(dtTbvsVal)})`;
    }
  }

  const tbody = document.getElementById("tbodyBcVcMatrix");
  if (tbody) {
    const theadRow = tbody.closest("table")?.querySelector("thead tr");
    if (theadRow && !theadRow.querySelector('[data-col="cp-dt"]')) {
      const thCpDt = document.createElement("th");
      thCpDt.setAttribute("data-col", "cp-dt");
      thCpDt.textContent = "CP/DT";
      theadRow.appendChild(thCpDt);
    }

    const tongCaNam = tinhTongMang12(tongTheoThang);
    const tongDtCaNam = tinhTongMang12(dtTheoThang);
    const colHighlight = thangChon !== "ALL" ? Number(thangChon) - 1 : -1;

    const renderCells12 = (arr12, formatter = dinhDangSoBang) => {
      let s = "";
      for (let m = 0; m < 12; m++) {
        const cls = m === colHighlight ? ' class="bc-col-active"' : "";
        s += `<td${cls}>${formatter(arr12[m], m)}</td>`;
      }
      return s;
    };

    const cpTrenDtCaNam = tongDtCaNam > 0 ? `${dinhDangPct(tongCaNam, tongDtCaNam)}%` : "-";
    let html = danhMuc.map((cat) => {
      const sumRow = tinhTongMang12(cat.thang);
      const tyTrong = tongCaNam > 0 ? `${dinhDangPct(sumRow, tongCaNam)}%` : "0%";
      const cpTrenDtRow = tongDtCaNam > 0 ? `${dinhDangPct(sumRow, tongDtCaNam)}%` : "-";
      return `<tr><td>${escapeHtml(cat.ten)}</td>${renderCells12(cat.thang)}<td style="font-weight:700;">${dinhDangSoBang(sumRow)}</td><td>${tyTrong}</td><td>${cpTrenDtRow}</td></tr>`;
    }).join("");

    html += `<tr class="bc-row-total"><td>TỔNG CỘNG CHI PHÍ VẬN CHUYỂN</td>${renderCells12(tongTheoThang)}<td>${dinhDangSoBang(tongCaNam)}</td><td>${tongCaNam > 0 ? "100%" : "0%"}</td><td>${cpTrenDtCaNam}</td></tr>`;
    html += `<tr style="background:#f0fdf4;color:#14532d;"><td>Tổng doanh thu</td>${renderCells12(dtTheoThang)}<td>${dinhDangSoBang(tongDtCaNam)}</td><td>${tongDtCaNam > 0 ? "100%" : "-"}</td><td>${tongDtCaNam > 0 ? "100.0%" : "-"}</td></tr>`;
    html += `<tr style="background:#fffbeb;color:#92400e;"><td>Chi phí / Doanh thu</td>${renderCells12(dtTheoThang, (dtM, m) => {
      const cpM = Number(tongTheoThang[m]) || 0;
      return Number(dtM) > 0 ? `${dinhDangPct(cpM, dtM)}%` : "-";
    })}<td>${cpTrenDtCaNam}</td><td>${cpTrenDtCaNam}</td><td>-</td></tr>`;

    tbody.innerHTML = html;
  }

  const nganhChon = duLieuNam.nganhChon || chuanHoaNganhVC(nganhHienTai);
  capNhatBieuDoTrend(thangChon, nganhChon, tongTheoThang, duLieuBaNganh);
  capNhatBieuDoPie(thangChon, nganhChon, maTran, duLieuBaNganh);
  capNhatBieuDoBar4(thangChon, nganhChon, tongCP, tongDT, maTran, duLieuBaNganh);

  const panelAi = document.getElementById("panelAiPhanTichVC");
  const noiDungAi = document.getElementById("noiDungAiVC");
  const btnCopyAi = document.getElementById("btnCopyAiVC");
  if (panelAi && panelAi.style.display === "block" && noiDungAi) {
    const { nam: namAi, xeChon: xeAi, nganhChon: ngAi } = layThongTinBoLocVaMaTranVC();
    damBaoDuLieuPhanTichVC(namAi, xeAi, ngAi)
      .then(() => {
        if (noiDungAi) noiDungAi.innerHTML = taoBanPhanTichNhanhVC();
      })
      .catch(() => {
        if (noiDungAi) noiDungAi.innerHTML = taoBanPhanTichNhanhVC();
      })
      .finally(() => {
        if (btnCopyAi) {
          const hasData = Boolean(layThongTinBoLocVaMaTranVC().maTran);
          btnCopyAi.disabled = !hasData;
          btnCopyAi.style.opacity = hasData ? "1" : "0.5";
        }
      });
  }
}

function ganNutXuatPdfVaExcelVC() {
  const btnTai = document.getElementById("btnTaiBaoCaoVC");
  if (!btnTai?.parentNode) return;

  const taoNut = (id, title, htmlIcon, bg, onClick) => {
    if (document.getElementById(id)) return;
    const btn = document.createElement("button");
    btn.id = id;
    btn.type = "button";
    btn.title = title;
    btn.innerHTML = htmlIcon;
    btn.style.cssText = `padding: 8px 12px; border: none; border-radius: 8px; background: ${bg}; color: #fff; font-size: 12.5px; font-weight: 700; cursor: pointer; white-space: nowrap; display: inline-flex; align-items: center; gap: 5px; margin-left: 6px;`;
    btn.addEventListener("click", onClick);
    btnTai.parentNode.insertBefore(btn, btnTai.nextSibling);
  };

  taoNut("btnXuatExcelBaoCaoVC", "Xuất Excel (.xlsx) 3 Bảng Chi Phí Vận Chuyển trong 1 Sheet", `<i class="fa-solid fa-file-excel"></i> XLSX`, "#15803d", () => window.xuatExcelBaoCaoVC());
  taoNut("btnXuatPdfBaoCaoVC", "In / Xuất PDF Bảng Chi Phí Vận Chuyển", `<i class="fa-solid fa-file-pdf"></i> PDF`, "#dc2626", () => window.xuatPdfBaoCaoVC());
}

function taiThuVienExcelJS() {
  if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
  if (excelJsLoadingPromise) return excelJsLoadingPromise;
  excelJsLoadingPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js";
    script.onload = () => (window.ExcelJS ? resolve(window.ExcelJS) : reject(new Error("Không khởi tạo được ExcelJS.")));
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
  const tongCaNam = tinhTongMang12(tongTheoThang);
  const tongBienPhiNam = tinhTongMang12(bienPhiTheoThang);
  const tongDinhPhiNam = tinhTongMang12(dinhPhiTheoThang);

  const renderRowCells = (arr12, extraCls = "") => {
    let s = "";
    for (let m = 0; m < 12; m++) {
      const cls = `txt-right num-cell${extraCls}${m === colHighlight ? " col-active" : ""}`;
      s += `<td class="${cls}">${dinhDangSoBang(arr12[m])}</td>`;
    }
    return s;
  };

  const rowsHtml = danhMuc.map((cat) => {
    const sumRow = tinhTongMang12(cat.thang);
    const tyTrong = tongCaNam > 0 ? `${dinhDangPct(sumRow, tongCaNam)}%` : "0.0%";
    return `<tr><td class="txt-left">${escapeHtml(cat.ten)}</td>${renderRowCells(cat.thang)}<td class="txt-right num-cell" style="font-weight:bold;">${dinhDangSoBang(sumRow)}</td><td class="txt-right num-cell">${tyTrong}</td></tr>`;
  }).join("");

  const thMonths = LABELS_12_THANG.map((t) => `<th style="width: 5.6%;">T${t}</th>`).join("");

  return `
    <div class="${pageBreakBefore ? "page-break" : ""}">
      <div class="table-section-title">${escapeHtml(tieuDeBang)}</div>
      <div class="unit-note">Đơn vị tính: Đồng (VNĐ)</div>
      <table>
        <thead>
          <tr>
            <th style="width: 22.0%;">HẠNG MỤC CHI PHÍ</th>
            ${thMonths}
            <th style="width: 6.8%;">TỔNG CỘNG</th>
            <th style="width: 4.2%;">TỶ TRỌNG</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
          <tr class="row-sub-total"><td class="txt-left">CỘNG ĐỊNH PHÍ</td>${renderRowCells(dinhPhiTheoThang)}<td class="txt-right num-cell">${dinhDangSoBang(tongDinhPhiNam)}</td><td class="txt-right num-cell">${dinhDangPct(tongDinhPhiNam, tongCaNam)}%</td></tr>
          <tr class="row-sub-total"><td class="txt-left">CỘNG BIẾN PHÍ</td>${renderRowCells(bienPhiTheoThang)}<td class="txt-right num-cell">${dinhDangSoBang(tongBienPhiNam)}</td><td class="txt-right num-cell">${dinhDangPct(tongBienPhiNam, tongCaNam)}%</td></tr>
          <tr class="row-total"><td class="txt-left">${escapeHtml(labelTongCong)}</td>${renderRowCells(tongTheoThang)}<td class="txt-right num-cell">${dinhDangSoBang(tongCaNam)}</td><td class="txt-right num-cell">${tongCaNam > 0 ? "100%" : "0.0%"}</td></tr>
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
        <title>Báo Cáo Chi Phí Vận Chuyển ${escapeHtml(labelKy)} - ${escapeHtml(labelNganh)}</title>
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
          <span style="font-size:12px; color:#334155;">Báo cáo chi phí vận chuyển <b>${escapeHtml(labelKy)}</b> — <b>${escapeHtml(labelNganh)}</b> — <b>${escapeHtml(labelXe)}</b> (3 bảng)</span>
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
  const tongCaNam = tinhTongMang12(tongTheoThang);
  const tongBienPhiNam = tinhTongMang12(bienPhiTheoThang);
  const tongDinhPhiNam = tinhTongMang12(dinhPhiTheoThang);

  const thinBorder = {
    top: { style: "thin", color: { argb: "FF000000" } },
    left: { style: "thin", color: { argb: "FF000000" } },
    bottom: { style: "thin", color: { argb: "FF000000" } },
    right: { style: "thin", color: { argb: "FF000000" } }
  };
  const fills = {
    header: { type: "pattern", pattern: "solid", fgColor: { argb: "FFBFBFBF" } },
    subTotal: { type: "pattern", pattern: "solid", fgColor: { argb: "FFE5E7EB" } },
    total: { type: "pattern", pattern: "solid", fgColor: { argb: "FFA6A6A6" } },
    activeCol: { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF3C7" } }
  };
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
  const headerRow = ws.getRow(headerRowIdx);
  headerRow.height = 22;
  EXCEL_HEADERS.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: "Times New Roman", size: 10, bold: true, color: { argb: "FF000000" } };
    cell.fill = fills.header;
    cell.border = thinBorder;
    cell.alignment = { horizontal: idx === 0 ? "left" : "center", vertical: "middle", wrapText: true };
  });

  const ghiDongDuLieu = (rowIdx, nhan, arrThang, tongVal, pctVal, opts = {}) => {
    const { fillStyle = null, fontSize = 10, boldLabel = false, boldMonths = false, boldSum = true, boldPct = false } = opts;
    const row = ws.getRow(rowIdx);
    row.height = fillStyle ? 20 : 19;

    const cNhan = row.getCell(1);
    cNhan.value = nhan;
    cNhan.font = { name: "Times New Roman", size: fontSize, bold: boldLabel, color: { argb: "FF000000" } };
    if (fillStyle) cNhan.fill = fillStyle;
    cNhan.border = thinBorder;
    cNhan.alignment = { horizontal: "left", vertical: "middle", wrapText: !fillStyle };

    for (let m = 0; m < 12; m++) {
      const c = row.getCell(m + 2);
      c.value = Math.round(Number(arrThang[m]) || 0);
      c.numFmt = numFmtSo;
      c.font = { name: "Times New Roman", size: fontSize, bold: boldMonths, color: { argb: "FF000000" } };
      if (m === colHighlight) c.fill = fills.activeCol;
      else if (fillStyle) c.fill = fillStyle;
      c.border = thinBorder;
      c.alignment = { horizontal: "right", vertical: "middle" };
    }

    const cTong = row.getCell(14);
    cTong.value = Math.round(Number(tongVal) || 0);
    cTong.numFmt = numFmtSo;
    cTong.font = { name: "Times New Roman", size: fontSize, bold: boldSum, color: { argb: "FF000000" } };
    if (fillStyle) cTong.fill = fillStyle;
    cTong.border = thinBorder;
    cTong.alignment = { horizontal: "right", vertical: "middle" };

    const cPct = row.getCell(15);
    cPct.value = pctVal;
    cPct.numFmt = numFmtPct;
    cPct.font = { name: "Times New Roman", size: fontSize, bold: boldPct, color: { argb: "FF000000" } };
    if (fillStyle) cPct.fill = fillStyle;
    cPct.border = thinBorder;
    cPct.alignment = { horizontal: "right", vertical: "middle" };
  };

  let curRowIdx = headerRowIdx + 1;
  danhMuc.forEach((cat) => {
    const sumRow = tinhTongMang12(cat.thang);
    ghiDongDuLieu(curRowIdx++, cat.ten, cat.thang, sumRow, tongCaNam > 0 ? sumRow / tongCaNam : 0);
  });

  ghiDongDuLieu(curRowIdx++, "CỘNG ĐỊNH PHÍ", dinhPhiTheoThang, tongDinhPhiNam, tongCaNam > 0 ? tongDinhPhiNam / tongCaNam : 0, {
    fillStyle: fills.subTotal, boldLabel: true, boldMonths: true, boldPct: true
  });
  ghiDongDuLieu(curRowIdx++, "CỘNG BIẾN PHÍ", bienPhiTheoThang, tongBienPhiNam, tongCaNam > 0 ? tongBienPhiNam / tongCaNam : 0, {
    fillStyle: fills.subTotal, boldLabel: true, boldMonths: true, boldPct: true
  });
  ghiDongDuLieu(curRowIdx++, labelTongCong, tongTheoThang, tongCaNam, tongCaNam > 0 ? 1 : 0, {
    fillStyle: fills.total, fontSize: 10.5, boldLabel: true, boldMonths: true, boldPct: true
  });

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
      ...Array(12).fill({ width: 14 }),
      { width: 17 },
      { width: 11 }
    ];

    const cHeader = ws.getCell(1, 1);
    cHeader.value = "CÔNG TY CỔ PHẦN VẬT TƯ HẬU GIANG - BỘ PHẬN VẬN CHUYỂN & LOGISTICS";
    cHeader.font = { name: "Times New Roman", size: 11, bold: true, color: { argb: "FF000000" } };
    ws.getRow(1).height = 20;

    let nextRow = 3;
    nextRow = ghiKhoiBangVaoSheetExcelVC(ws, nextRow, `BÁO CÁO TỔNG HỢP CHI PHÍ VẬN CHUYỂN ${labelKy} — ${labelNganh} (${labelXe})`, chinh, colHighlight, "TỔNG CỘNG CHI PHÍ VẬN CHUYỂN");
    nextRow = ghiKhoiBangVaoSheetExcelVC(ws, nextRow + 1, `BÁO CÁO CHI PHÍ VẬN CHUYỂN ${labelKy} — NGÀNH SƠN (${labelXe})`, son, colHighlight, "TỔNG CỘNG VẬN CHUYỂN — NGÀNH SƠN");
    ghiKhoiBangVaoSheetExcelVC(ws, nextRow + 1, `BÁO CÁO CHI PHÍ VẬN CHUYỂN ${labelKy} — NGÀNH THIẾT BỊ VỆ SINH (TBVS) (${labelXe})`, tbvs, colHighlight, "TỔNG CỘNG VẬN CHUYỂN — NGÀNH TBVS");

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

async function taiVaRenderTheoBoLoc(batBuocTaiLai = false) {
  const nam = Number(document.getElementById("bcVcNam")?.value || new Date().getFullYear());
  const xeChon = document.getElementById("bcVcXe")?.value || "ALL";
  const nganhChon = chuanHoaNganhVC(nganhHienTai);

  const duLieuChinh = await taiDuLieuBaoCaoVCTuServer(nam, xeChon, batBuocTaiLai, nganhChon);
  const dlAll = cacheBaoCaoVC.get(`${nam}_${xeChon}_All`);
  const dlSon = cacheBaoCaoVC.get(`${nam}_${xeChon}_Sơn`);
  const dlTbvs = cacheBaoCaoVC.get(`${nam}_${xeChon}_TBVS`);

  const duLieuBaNganh = (dlAll || dlSon || dlTbvs)
    ? {
        all: dlAll ? tongHopMaTranVC(dlAll) : (nganhChon === "All" ? tongHopMaTranVC(duLieuChinh) : null),
        son: dlSon ? tongHopMaTranVC(dlSon) : (nganhChon === "Sơn" ? tongHopMaTranVC(duLieuChinh) : null),
        tbvs: dlTbvs ? tongHopMaTranVC(dlTbvs) : (nganhChon === "TBVS" ? tongHopMaTranVC(duLieuChinh) : null)
      }
    : null;

  renderGiaoDienBaoCaoVC(duLieuChinh, duLieuBaNganh);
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

  const layMaTran = (ng) => {
    const dl = cacheBaoCaoVC.get(`${nam}_${xeChon}_${ng}`);
    return dl ? tongHopMaTranVC(dl) : null;
  };

  return {
    nam,
    thangChon,
    xeChon,
    nganhChon,
    tenXe,
    maTran: layMaTran(nganhChon),
    maTranSon: layMaTran("Sơn"),
    maTranTbvs: layMaTran("TBVS")
  };
}

function tinhChiSoTheoKyVC(maTran, thangChon, kmQuyDoiRieng = null, tongDtThamChieu = null) {
  if (!maTran) return null;
  const isAll = thangChon === "ALL";
  const idx = Number(thangChon) - 1;

  const tongCP = isAll ? tinhTongMang12(maTran.tongTheoThang) : (maTran.tongTheoThang[idx] || 0);
  const tongBP = isAll ? tinhTongMang12(maTran.bienPhiTheoThang) : (maTran.bienPhiTheoThang[idx] || 0);
  const tongDP = isAll ? tinhTongMang12(maTran.dinhPhiTheoThang) : (maTran.dinhPhiTheoThang[idx] || 0);
  const tongDT = isAll ? tinhTongMang12(maTran.doanhThu) : (maTran.doanhThu[idx] || 0);
  const tongKm = isAll ? (maTran.tongKmPhuongTien || 0) : (maTran.km[idx] || 0);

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
    if (!cacheBaoCaoVC.has(`${nam}_${x}_${ng}`)) danhSachCanTai.push({ x, ng });
  };

  kiemTraThem(xeChon, nganhChon);
  kiemTraThem(xeChon, "Sơn");
  kiemTraThem(xeChon, "TBVS");

  if (xeChon === "ALL" && nganhChon === "All") {
    const dsXe = await taiDanhSachXeVC(false);
    if (dsXe) {
      let dem = 0;
      for (const xeKey of dsXe.keys()) {
        if (dem >= 15) break;
        kiemTraThem(xeKey, "All");
        dem++;
      }
    }
  }

  for (let i = 0; i < danhSachCanTai.length; i += 3) {
    const batch = danhSachCanTai.slice(i, i + 3);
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
    if (ky.pctDP >= 45) {
      danhGia.cauTrucPhi.push(`Định phí đang chiếm ${ky.pctDP.toFixed(1)}% tổng chi phí (mức khá cao): xe chạy ít hoặc nằm bãi sẽ dồn gánh nặng chi phí cố định lên từng chuyến. Hướng đi: tăng vòng quay xe/số chuyến và rà soát xe kém hiệu quả.`);
    } else if (ky.pctBP >= 65) {
      danhGia.cauTrucPhi.push(`Biến phí đang chiếm ${ky.pctBP.toFixed(1)}% tổng chi phí (nhạy cảm với giá dầu, BOT và lương chuyến/km). Hướng đi: tối ưu tuyến đường, kiểm soát định mức nhiên liệu/BOT và cơ cấu lại đơn giá lương chuyến/sản lượng.`);
    } else {
      danhGia.cauTrucPhi.push(`Cơ cấu Định phí (${ky.pctDP.toFixed(1)}%) và Biến phí (${ky.pctBP.toFixed(1)}%) cân bằng tương đối. Hướng đi: duy trì kỷ luật phân loại hạng mục để tránh sai lệch tỷ trọng.`);
    }
  }

  if (ky.tongKm > 0 && ky.tongDT > 0) {
    const chenhSign = ky.chenhLechDtKmVsCpKm >= 0 ? "+" : "";
    const chenhText = `${chenhSign}${dinhDangDonGia(ky.chenhLechDtKmVsCpKm)}`;
    if (ky.doanhThuKm < ky.donGiaTongKm) {
      danhGia.donBayKmDt.push(`Cảnh báo đòn bẩy: Doanh thu/km tính theo km/2 (${dinhDangDonGia(ky.doanhThuKm)}) đang thấp hơn Tổng CP/km đi về (${dinhDangDonGia(ky.donGiaTongKm)}), chênh lệch ${chenhText}, CP/DT ở mức ${ky.pctDT.toFixed(1)}%. Hướng đi: rà soát cước, tăng tỷ lệ lấp đầy và ghép hàng chiều về.`);
    } else if (ky.pctDT > 35) {
      danhGia.donBayKmDt.push(`Doanh thu/km tính theo km/2 (${dinhDangDonGia(ky.doanhThuKm)}) cao hơn Tổng CP/km đi về (${dinhDangDonGia(ky.donGiaTongKm)}) với chênh lệch ${chenhText}, nhưng CP/DT đạt ${ky.pctDT.toFixed(1)}%. Hướng đi: kéo giảm Biến phí/km và tăng km hiệu quả để trải đều Định phí/km.`);
    } else {
      danhGia.donBayKmDt.push(`Hiệu quả đòn bẩy khá tích cực: Doanh thu/km tính theo km/2 (${dinhDangDonGia(ky.doanhThuKm)}) vượt Tổng CP/km đi về (${dinhDangDonGia(ky.donGiaTongKm)}) với chênh lệch ${chenhText}, CP/DT ở mức ${ky.pctDT.toFixed(1)}%.`);
    }
  } else {
    danhGia.donBayKmDt.push(`Thiếu hoặc bằng 0 dữ liệu km hoặc doanh thu trong kỳ: cần kiểm tra đồng bộ dữ liệu TUYENDUONG trước khi đánh giá đòn bẩy.`);
  }

  if (sonKy && tbvsKy) {
    if (chenhLechSonTbvs !== 0) {
      const nganhNangHon = chenhLechSonTbvs > 0 ? "Sơn" : "TBVS";
      const nganhThapHon = nganhNangHon === "Sơn" ? "TBVS" : "Sơn";
      const infoCao = nganhNangHon === "Sơn" ? sonKy : tbvsKy;
      const infoThap = nganhNangHon === "Sơn" ? tbvsKy : sonKy;
      danhGia.soSanhNganh.push(`Ngành ${nganhNangHon} có tổng chi phí cao hơn ${nganhThapHon} (${dinhDangTienVND(Math.abs(chenhLechSonTbvs))}), CP/DT ${infoCao.pctDT.toFixed(1)}% so với ${infoThap.pctDT.toFixed(1)}%, DT/km (km/2) ${dinhDangDonGia(infoCao.doanhThuKm)} so với ${dinhDangDonGia(infoThap.doanhThuKm)}.`);
    } else {
      danhGia.soSanhNganh.push(`Tổng chi phí giữa ngành Sơn và TBVS đang tương đương nhau.`);
    }
  }

  if (xeChon === "ALL" && nganhChon === "All" && Array.isArray(chiTietTungXe) && chiTietTungXe.length > 0) {
    const xeCoDuLieu = chiTietTungXe.filter((x) => x.tongCP > 0);
    const xeCpDtCao = [...xeCoDuLieu].filter((x) => x.tongDT > 0).sort((a, b) => b.pctDT - a.pctDT)[0];
    const xeDonGiaCao = [...xeCoDuLieu].filter((x) => x.tongKm > 0).sort((a, b) => b.donGiaTongKm - a.donGiaTongKm)[0];
    const xeDinhPhiKmCao = [...xeCoDuLieu].sort((a, b) => b.donGiaDpKm - a.donGiaDpKm)[0];
    const goiY = [];
    if (xeCpDtCao) goiY.push(`CP/DT cao nhất là xe ${xeCpDtCao.xeLabel} (${xeCpDtCao.pctDT.toFixed(1)}%)`);
    if (xeDonGiaCao) goiY.push(`Tổng CP/km cao nhất là xe ${xeDonGiaCao.xeLabel} (${dinhDangDonGia(xeDonGiaCao.donGiaTongKm)})`);
    if (xeDinhPhiKmCao) goiY.push(`Định phí/km cao nhất là xe ${xeDinhPhiKmCao.xeLabel} (${dinhDangDonGia(xeDinhPhiKmCao.donGiaDpKm)})`);
    danhGia.tungXe.push(`Rà soát các xe có CP/km hoặc CP/DT cao bất thường để điều tiết tuyến hoặc thuê chuyến linh hoạt.${goiY.length ? ` Điểm cần soi trước: ${goiY.join("; ")}.` : ""}`);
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
        `Chi phí kỳ chiếm ${cpChiemTongDtStr} tổng doanh thu (${dinhDangTienTrieu(ky.tongDT)}). Với biên lãi gộp hàng ~${pctLaiHang}%, xe nằm không chỉ nên đi nếu doanh thu hàng tối thiểu gấp ${heSoHoaVon} lần biến phí chuyến.`
      ]
    };
  }

  const bp100Km = Math.round(bpKmThamChieu * 100);
  const dtHoaVon100Km = Math.round(bp100Km / bienLoiNhuanHang);
  const dtAnToan100Km = Math.round(bp100Km / (bienLoiNhuanHang * 0.6));

  return {
    bpKmThamChieu,
    lines: [
      `Chi phí kỳ chiếm ${cpChiemTongDtStr} tổng doanh thu (${dinhDangTienTrieu(ky.tongDT)}). Với biên lãi gộp hàng ~${pctLaiHang}%, doanh thu đơn hàng cần lớn hơn ${heSoHoaVon} lần biến phí chuyến.`,
      `Theo Biến phí/km hiện tại (${dinhDangDonGia(bpKmThamChieu)}): chuyến 100 km đi - về tốn biến phí ~${dinhDangTienVND(bp100Km)}, cần tối thiểu ~${dinhDangTienVND(dtHoaVon100Km)} tiền hàng để hòa vốn biến phí chuyến (và nên từ ~${dinhDangTienVND(dtAnToan100Km)} trở lên).`
    ]
  };
}

function taoVanBanTomTatCopyVC() {
  const info = taoPhanTichSauDataVC();
  if (!info) return "";
  const { nam, thangChon, nganhChon, tenXe, ky, sonKy, tbvsKy, pctSon, pctTbvs, chenhLechSonTbvs, chiTietTungXe } = info;
  const danhGia = taoDanhGiaLyThuyetVC(info);
  const donNho = taoDanhGiaDonNhoKhiXeNamKhongVC(info);
  const kyLabel = thangChon === "ALL" ? `Cả năm ${nam}` : `Tháng ${thangChon}/${nam}`;
  const chenhSign = ky.chenhLechDtKmVsCpKm >= 0 ? "+" : "";

  const soSanhNganhText = (sonKy && tbvsKy)
    ? `Sơn: ${dinhDangTienVND(sonKy.tongCP)} (${pctSon}%, CP/km ${dinhDangDonGia(sonKy.donGiaTongKm)}, DT/km [km/2] ${dinhDangDonGia(sonKy.doanhThuKm)}, CP/DT ${sonKy.pctDT.toFixed(1)}%) vs TBVS: ${dinhDangTienVND(tbvsKy.tongCP)} (${pctTbvs}%, CP/km ${dinhDangDonGia(tbvsKy.donGiaTongKm)}, DT/km [km/2] ${dinhDangDonGia(tbvsKy.doanhThuKm)}, CP/DT ${tbvsKy.pctDT.toFixed(1)}%) | Chênh lệch CP (Sơn - TBVS): ${chenhLechSonTbvs >= 0 ? "+" : ""}${dinhDangTienVND(chenhLechSonTbvs)}`
    : "Chưa có đủ dữ liệu so sánh cả 2 ngành Sơn và TBVS";

  const lines = [
    `Hãy phân tích dữ liệu vận chuyển dưới đây (lưu ý: Doanh thu/km tính theo km/2 một chiều, Chi phí/km tính theo km thực tế đi về): chỉ ra điểm bất thường, nguyên nhân chính và đề xuất hành động ưu tiên.`,
    `DỮ LIỆU & PHÂN TÍCH SÂU BÁO CÁO CHI PHÍ VẬN CHUYỂN (BAOCAO-VANCHUYEN)`,
    `- Kỳ phân tích: ${kyLabel} | Ngành: ${nganhChon} | Xe: ${tenXe}`,
    `- Tổng chi phí: ${dinhDangTienVND(ky.tongCP)} | Chi phí / tổng doanh thu: ${ky.pctTongDT.toFixed(1)}% (${dinhDangTienTrieu(ky.tongDT)}) | CP/DT kỳ: ${ky.pctDT.toFixed(1)}% | Biến phí: ${dinhDangTienVND(ky.tongBP)} (${ky.pctBP.toFixed(1)}%) | Định phí: ${dinhDangTienVND(ky.tongDP)} (${ky.pctDP.toFixed(1)}%)`,
    ` -> Đánh giá cơ cấu phí: ${danhGia.cauTrucPhi.join(" ")}`,
    `- Hiệu quả km & doanh thu: Km thực tế ${Math.round(ky.tongKm).toLocaleString("vi-VN")} km (km/2: ${Math.round(ky.km1Chieu).toLocaleString("vi-VN")} km) | Tổng CP/km: ${dinhDangDonGia(ky.donGiaTongKm)} (BP/km: ${dinhDangDonGia(ky.donGiaBpKm)}, ĐP/km: ${dinhDangDonGia(ky.donGiaDpKm)}) | Doanh thu: ${dinhDangTienVND(ky.tongDT)} (DT/km [km/2]: ${dinhDangDonGia(ky.doanhThuKm)}, chênh lệch: ${chenhSign}${dinhDangDonGia(ky.chenhLechDtKmVsCpKm)}) | CP/DT: ${ky.pctDT.toFixed(1)}%`,
    ` -> Đánh giá km/doanh thu: ${danhGia.donBayKmDt.join(" ")}`,
    `- So sánh Sơn vs TBVS (${kyLabel}): ${soSanhNganhText}`,
    ` -> Đánh giá Sơn vs TBVS: ${danhGia.soSanhNganh.join(" ")}`,
    `- Đơn nhỏ khi xe nằm không (BP/km tham chiếu: ${dinhDangDonGia(donNho.bpKmThamChieu)}): ${donNho.lines.join(" ")}`
  ];

  if (chiTietTungXe?.length) {
    lines.push(`\n- Phân tích chi tiết từng xe (${kyLabel}):`);
    chiTietTungXe.forEach((x, idx) => {
      const tyTrongXe = ky.tongCP > 0 ? ((x.tongCP / ky.tongCP) * 100).toFixed(1) : "0.0";
      lines.push(` ${idx + 1}. Xe ${x.xeLabel}: ${dinhDangTienVND(x.tongCP)} (${tyTrongXe}%) | Km: ${Math.round(x.tongKm).toLocaleString("vi-VN")} km (km/2: ${Math.round(x.km1Chieu).toLocaleString("vi-VN")} km) | CP/km: ${dinhDangDonGia(x.donGiaTongKm)} (BP/km: ${dinhDangDonGia(x.donGiaBpKm)}, ĐP/km: ${dinhDangDonGia(x.donGiaDpKm)}) | Doanh thu: ${dinhDangTienVND(x.tongDT)} (DT/km [km/2]: ${dinhDangDonGia(x.doanhThuKm)}, CP/DT ${x.pctDT.toFixed(1)}%)`);
    });
    if (danhGia.tungXe.length) {
      lines.push(` -> Đánh giá từng xe: ${danhGia.tungXe.join(" ")}`);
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

  const { thangChon, nganhChon, tenXe, ky, sonKy, tbvsKy, pctSon, pctTbvs, chenhLechSonTbvs, chiTietTungXe } = info;
  const danhGia = taoDanhGiaLyThuyetVC(info);
  const donNho = taoDanhGiaDonNhoKhiXeNamKhongVC(info);
  const kyLabel = thangChon === "ALL" ? `Cả năm ${info.nam}` : `Tháng ${thangChon}/${info.nam}`;
  const chenhSign = ky.chenhLechDtKmVsCpKm >= 0 ? "+" : "";
  const cpChiemTongDtStr = ky.pctTongDT.toFixed(1) + "%";

  let demLoa = 0;
  const taoNutLoaHtml = (vanBan) => {
    const text = String(vanBan || "").trim();
    if (!text) return "";
    const key = `loa_vc_${++demLoa}`;
    danhSachVanBanLoaVC.set(key, text);
    return `<button type="button" class="btn-loa-ai-vc" data-loa-key="${key}" title="Nghe đọc dòng này" style="flex-shrink:0;width:24px;height:24px;border:none;border-radius:999px;background:#e0f2fe;color:#0369a1;font-size:11px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;"><i class="fa-solid fa-volume-high"></i></button>`;
  };

  const renderNhanXetBox = (arrText) => {
    if (!arrText?.length) return "";
    return `<div style="margin-top:8px;padding:8px 10px;border-radius:8px;background:#f8fafc;border-left:3px solid #0284c7;color:#334155;font-size:12px;line-height:1.45;">${
      arrText.map((t) => `<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:4px;"><span style="flex:1;">${escapeHtml(t)}</span>${taoNutLoaHtml(t)}</div>`).join("")
    }</div>`;
  };

  const soSanhNganhHtml = (sonKy && tbvsKy)
    ? (() => {
        const nganhLonHon = chenhLechSonTbvs > 0 ? "Ngành Sơn" : chenhLechSonTbvs < 0 ? "Ngành TBVS" : "Hai ngành tương đương";
        const chenhAbs = dinhDangTienVND(Math.abs(chenhLechSonTbvs));
        const dongChenhLech = `Chênh lệch tổng chi phí (${kyLabel}): ${nganhLonHon} cao hơn ${chenhAbs}.`;
        const renderRowNganh = (tenNganh, mau, k, pctNganh, isLast) => {
          const border = isLast ? "" : "border-bottom:1px solid #e2e8f0;";
          const textDoc = `${tenNganh} (${kyLabel}): tổng chi phí ${dinhDangTienVND(k.tongCP)}, chiếm ${pctNganh}%, biến phí trên km ${dinhDangDonGia(k.donGiaBpKm)}, định phí trên km ${dinhDangDonGia(k.donGiaDpKm)}, doanh thu trên km một chiều ${dinhDangDonGia(k.doanhThuKm)}, chi phí trên doanh thu ${k.pctDT.toFixed(1)}%.`;
          return `<tr>
            <td style="padding:6px 8px;${border}font-weight:700;color:${mau};">${escapeHtml(tenNganh)}</td>
            <td style="padding:6px 8px;${border}text-align:right;font-weight:700;">${dinhDangTienVND(k.tongCP)}</td>
            <td style="padding:6px 8px;${border}text-align:right;">${pctNganh}%</td>
            <td style="padding:6px 8px;${border}text-align:right;">${dinhDangDonGia(k.donGiaBpKm)}</td>
            <td style="padding:6px 8px;${border}text-align:right;">${dinhDangDonGia(k.donGiaDpKm)}</td>
            <td style="padding:6px 8px;${border}text-align:right;font-weight:700;color:#15803d;">${dinhDangDonGia(k.doanhThuKm)}</td>
            <td style="padding:6px 8px;${border}text-align:right;">${k.pctDT.toFixed(1)}%</td>
            <td style="padding:6px 8px;${border}text-align:center;">${taoNutLoaHtml(textDoc)}</td>
          </tr>`;
        };
        return `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;margin-bottom:8px;color:#1e293b;">
            <span>Chênh lệch tổng chi phí (${escapeHtml(kyLabel)}): <b>${escapeHtml(nganhLonHon)}</b> cao hơn <b>${chenhAbs}</b>.</span>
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
                ${renderRowNganh("Sơn", "#2563eb", sonKy, pctSon, false)}
                ${renderRowNganh("TBVS", "#dc2626", tbvsKy, pctTbvs, true)}
              </tbody>
            </table>
          </div>
          ${renderNhanXetBox(danhGia.soSanhNganh)}
        `;
      })()
    : `<div style="color:#64748b;font-size:12px;">Bấm <b>Tải</b> để nạp đầy đủ dữ liệu so sánh giữa ngành Sơn và TBVS.</div>`;

  const chiTietXeHtml = chiTietTungXe?.length
    ? (() => {
        const rowsXe = chiTietTungXe.map((x, idx) => {
          const tyTrongXe = ky.tongCP > 0 ? ((x.tongCP / ky.tongCP) * 100).toFixed(1) : "0.0";
          const dongXeDoc = `Hạng ${idx + 1}, xe ${x.xeLabel}: tổng chi phí ${dinhDangTienVND(x.tongCP)}, chiếm ${tyTrongXe}% tổng chi phí, quãng đường ${Math.round(x.tongKm).toLocaleString("vi-VN")} km, tổng chi phí trên km ${dinhDangDonGia(x.donGiaTongKm)}, biến phí trên km ${dinhDangDonGia(x.donGiaBpKm)}, định phí trên km ${dinhDangDonGia(x.donGiaDpKm)}, doanh thu ${dinhDangTienVND(x.tongDT)}, doanh thu trên km một chiều ${dinhDangDonGia(x.doanhThuKm)}, chi phí chiếm ${x.pctDT.toFixed(1)}% doanh thu.`;
          return `<tr>
            <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;font-weight:700;">#${idx + 1} Xe ${escapeHtml(x.xeLabel)}</td>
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
          </tr>`;
        }).join("");

        return `
          <div style="border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px;background:#ffffff;margin-top:12px;">
            <div style="font-weight:700;color:#0f172a;margin-bottom:8px;">3. Phân tích chi tiết riêng từng xe (${escapeHtml(kyLabel)})</div>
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
      })()
    : "";

  const dongTongQuanCauTruc = `Tổng chi phí ${kyLabel}: ${dinhDangTienVND(ky.tongCP)}, chiếm ${cpChiemTongDtStr} tổng doanh thu (${dinhDangTienTrieu(ky.tongDT)}). Biến phí: ${dinhDangTienVND(ky.tongBP)}, chiếm ${ky.pctBP.toFixed(1)}%. Định phí: ${dinhDangTienVND(ky.tongDP)}, chiếm ${ky.pctDP.toFixed(1)}%.`;

  return `
    <div style="margin-bottom:10px;color:#475569;font-size:12px;">
      Kỳ: <b>${escapeHtml(kyLabel)}</b> · Ngành đang xem: <b>${escapeHtml(nganhChon)}</b> · Xe: <b>${escapeHtml(tenXe)}</b> · Tổng chi phí kỳ: <b>${dinhDangTienVND(ky.tongCP)}</b>
    </div>
    <div style="display:flex;flex-direction:column;gap:12px;">
      <div style="border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px;background:#ffffff;">
        <div style="font-weight:700;color:#0f172a;margin-bottom:6px;">Cấu trúc chi phí & đánh giá định phí / biến phí (${escapeHtml(kyLabel)})</div>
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
        <div style="font-weight:700;color:#0f172a;margin-bottom:6px;">1. So sánh chi phí Sơn vs TBVS (${escapeHtml(kyLabel)})</div>
        ${soSanhNganhHtml}
      </div>
      <div style="border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px;background:#ffffff;">
        <div style="font-weight:700;color:#0f172a;margin-bottom:8px;">2. Hiệu quả đòn bẩy theo km & doanh thu (${escapeHtml(kyLabel)})</div>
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
      </div>
      ${chiTietXeHtml}
      <div style="border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px;background:#ffffff;margin-top:12px;">
        <div style="font-weight:700;color:#0f172a;margin-bottom:6px;">4. Quyết định cho xe đi khi có đơn nhỏ (xe đang nằm không)</div>
        ${renderNhanXetBox(donNho.lines)}
      </div>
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
      const key = btnLoa?.getAttribute("data-loa-key");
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
      if (panel.style.display === "block") {
        dungDocLoaVC();
        panel.style.display = "none";
        return;
      }
      const noiDungEl = document.getElementById("noiDungAiVC");
      if (noiDungEl) {
        noiDungEl.innerHTML = `<div style="color:#64748b;font-size:12px;display:flex;align-items:center;gap:6px;"><i class="fa-solid fa-spinner fa-spin"></i> Đang tính toán dữ liệu phân tích...</div>`;
      }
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
      item.addEventListener("click", () => setTimeout(capNhatHienThiNutAiVC, 0));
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
    document.getElementById("bcVcNam")?.addEventListener("change", () => taiVaRenderTheoBoLoc(false));
    document.getElementById("bcVcXe")?.addEventListener("change", () => taiVaRenderTheoBoLoc(false));
    document.getElementById("bcVcThang")?.addEventListener("change", () => taiVaRenderTheoBoLoc(false));

    const xuLyDoiNganh = (e) => {
      nganhHienTai = chuanHoaNganhVC(e.target.value);
      window.nganhHienTai = nganhHienTai;
      const selVcNganh = document.getElementById("bcVcNganh");
      if (selVcNganh && selVcNganh.value !== nganhHienTai) selVcNganh.value = nganhHienTai;
      taiVaRenderTheoBoLoc(false);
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
  await taiVaRenderTheoBoLoc(batBuocTaiLai);
};

window.xuatPdfBaoCaoVC = xuatPdfBaoCaoVC;
window.xuatExcelBaoCaoVC = xuatExcelBaoCaoVC;
