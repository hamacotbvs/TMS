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
    const xeKey = xeChon && xeChon !== "ALL" ? chuanHoaBienSo(xeChon) : "ALL";
    const cacheKey = `${namCanLay}_${xeKey}_${nganhChon}`;

    if (!batBuocTaiLai && cacheBaoCaoVC.has(cacheKey)) {
        return cacheBaoCaoVC.get(cacheKey);
    }

    const loadingEl = document.getElementById("loadingBaoCaoVC");
    let hasError = false;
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
    const bienSoGoc = xeKey !== "ALL" ? cacheDanhSachXe?.get(xeKey) : null;

    try {
        const promAgg = [];
        for (let thang = 1; thang <= 12; thang++) {
            if (nganhChon === "All") {
                const condsNL = [where("nam", "==", Number(namCanLay)), where("thang", "==", thang)];
                if (bienSoGoc) condsNL.push(where("bienSo", "==", bienSoGoc));
                const qNL = query(collection(db, "NHIENLIEU"), ...condsNL);
                promAgg.push(
                    getAggregateFromServer(qNL, { tong: sum("soTien") }).then((s) => {
                        nhienLieu[thang - 1] += Number(s.data().tong || 0);
                    })
                );
            }

            const condsEpass = [where("nam", "==", Number(namCanLay)), where("thang", "==", thang)];
            if (bienSoGoc) condsEpass.push(where("bienSo", "==", bienSoGoc));
            const qEpass = query(collection(db, "EPASS"), ...condsEpass);
            promAgg.push(
                getAggregateFromServer(qEpass, { tong: sum("soTien") }).then((s) => {
                    if (nganhChon !== "TBVS") {
                        phiCauDuong[thang - 1] += Number(s.data().tong || 0);
                    }
                })
            );

            const condsBcp = [where("nam", "==", Number(namCanLay)), where("thang", "==", thang)];
            if (bienSoGoc) condsBcp.push(where("bienSo", "==", bienSoGoc));
            const qBcp = query(collection(db, "BENCAUPHA"), ...condsBcp);
            promAgg.push(
                getAggregateFromServer(qBcp, { tong: sum("soTien") }).then((s) => {
                    if (nganhChon !== "TBVS") {
                        phiCauDuong[thang - 1] += Number(s.data().tong || 0);
                    }
                })
            );

            const condsTuyen = [where("nam", "==", Number(namCanLay)), where("thang", "==", thang)];
            if (nganhChon && nganhChon !== "All") condsTuyen.push(where("nganh", "==", nganhChon));
            if (bienSoGoc) condsTuyen.push(where("bienSo", "==", bienSoGoc));
            const qTuyen = query(collection(db, "TUYENDUONG"), ...condsTuyen);
            promAgg.push(
                getAggregateFromServer(qTuyen, {
                    tongDT: sum("thanhTien"),
                    tongKm: sum("kmKhachVtracking")
                }).then((s) => {
                    doanhThu[thang - 1] += Number(s.data().tongDT || 0);
                    km[thang - 1] += Number(s.data().tongKm || 0);
                })
            );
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
            nganhChon
        };
        cacheBaoCaoVC.set(cacheKey, ketQua);
        return ketQua;
    } catch (e) {
        hasError = true;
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
        if (loadingEl && !hasError) {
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
            const val = Number(c.thang[i] || 0);
            tongTheoThang[i] += val;
            if (c.loai === "BIEN_PHI") bienPhiTheoThang[i] += val;
            else dinhPhiTheoThang[i] += val;
        }
    });

    return {
        danhMuc,
        tongTheoThang,
        bienPhiTheoThang,
        dinhPhiTheoThang,
        doanhThu: duLieuNam.doanhThu,
        km: duLieuNam.km
    };
}

function renderGiaoDienBaoCaoVC(duLieuNam, duLieuBaNganh = null) {
    const thangChon = document.getElementById("bcVcThang")?.value || "ALL";
    const {
        danhMuc,
        tongTheoThang,
        bienPhiTheoThang,
        dinhPhiTheoThang,
        doanhThu: dtTheoThang,
        km: kmTheoThang
    } = tongHopMaTranVC(duLieuNam);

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

    const elTong = document.getElementById("bcVcKpiTong");
    const elTongSub = document.getElementById("bcVcKpiTongSub");
    const elBienPhi = document.getElementById("bcVcKpiBienPhi");
    const elBienPhiSub = document.getElementById("bcVcKpiBienPhiSub");
    const elDinhPhi = document.getElementById("bcVcKpiDinhPhi");
    const elDinhPhiSub = document.getElementById("bcVcKpiDinhPhiSub");
    const elDonGia = document.getElementById("bcVcKpiDonGia");
    const elTyLeDT = document.getElementById("bcVcKpiTyLeDT");

    if (elTong) elTong.textContent = dinhDangTienVND(tongCP);
    if (elTongSub) elTongSub.textContent = moTaSoSanh;
    if (elBienPhi) elBienPhi.textContent = dinhDangTienVND(tongBP);
    if (elBienPhiSub) elBienPhiSub.textContent = `Chiếm ${tongCP > 0 ? ((tongBP / tongCP) * 100).toFixed(1) : 0}% tổng chi phí`;
    if (elDinhPhi) elDinhPhi.textContent = dinhDangTienVND(tongDP);
    if (elDinhPhiSub) elDinhPhiSub.textContent = `Chiếm ${tongCP > 0 ? ((tongDP / tongCP) * 100).toFixed(1) : 0}% tổng chi phí`;

    const donGiaKm = tongKm > 0 ? Math.round(tongCP / tongKm).toLocaleString("vi-VN") : "0";
    const tyLeDT = tongDT > 0 ? ((tongCP / tongDT) * 100).toFixed(1) : "0.0";
    if (elDonGia) elDonGia.textContent = `${donGiaKm} đ/km`;
    if (elTyLeDT) elTyLeDT.textContent = `Chiếm ${tyLeDT}% doanh thu (${Math.round(tongKm).toLocaleString("vi-VN")} km)`;

    const tbody = document.getElementById("tbodyBcVcMatrix");
    if (tbody) {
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
        html += `<td>${dinhDangSoBang(tongCaNam)}</td><td>${tongCaNam > 0 ? "100%" : "0%"}</td></tr>`;
        tbody.innerHTML = html;
    }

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
                    if (valTbvs > 0 && heightTbvs >= 14) {
                        ctx.fillText(`${pctTbvs}%`, xPos, yTopTbvs + heightTbvs / 2);
                    }
                    const yTopSon = y.getPixelForValue(valSon);
                    if (valSon >= valTbvs) {
                        const visibleHeightSon = yTopTbvs - yTopSon;
                        if (valSon > 0 && visibleHeightSon >= 14) {
                            ctx.fillText(`${pctSon}%`, xPos, yTopSon + visibleHeightSon / 2);
                        }
                    } else if (bottomY - yTopSon >= 14) {
                        ctx.fillText(`${pctSon}%`, xPos, yTopSon + 8);
                    }
                } else if (nganhChon === "Sơn") {
                    const pctSon = arrTongAll[i] > 0 ? Math.round((arrTongSon[i] / arrTongAll[i]) * 100) : 0;
                    const yTopSon = y.getPixelForValue(valSon);
                    const heightSon = bottomY - yTopSon;
                    if (valSon > 0 && heightSon >= 14) {
                        ctx.fillText(`${pctSon}%`, xPos, yTopSon + heightSon / 2);
                    }
                } else if (nganhChon === "TBVS") {
                    const pctTbvs = arrTongAll[i] > 0 ? Math.round((arrTongTbvs[i] / arrTongAll[i]) * 100) : 0;
                    const yTopTbvs = y.getPixelForValue(valTbvs);
                    const heightTbvs = bottomY - yTopTbvs;
                    if (valTbvs > 0 && heightTbvs >= 14) {
                        ctx.fillText(`${pctTbvs}%`, xPos, yTopTbvs + heightTbvs / 2);
                    }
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
                    {
                        type: "line",
                        label: "Tổng",
                        data: dataAllHienThi,
                        borderColor: "#f1c40f",
                        backgroundColor: "#f1c40f",
                        borderWidth: 1.5,
                        tension: 0,
                        pointRadius: 0,
                        pointHoverRadius: 0,
                        fill: false,
                        order: 1
                    },
                    {
                        type: "bar",
                        label: "Ngành TBVS",
                        data: dataTbvsHienThi,
                        backgroundColor: "#e74c3c",
                        borderRadius: 4,
                        borderSkipped: "bottom",
                        barPercentage: 0.6,
                        categoryPercentage: 0.8,
                        grouped: false,
                        order: 2
                    },
                    {
                        type: "bar",
                        label: "Ngành Sơn",
                        data: dataSonHienThi,
                        backgroundColor: "#3498db",
                        borderRadius: 4,
                        borderSkipped: "bottom",
                        barPercentage: 0.8,
                        categoryPercentage: 0.8,
                        grouped: false,
                        order: 3
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    x: {
                        grid: { display: false },
                        ticks: { color: "#94a3b8", font: { size: 12 } }
                    },
                    y: {
                        beginAtZero: true,
                        grace: "35%",
                        grid: { color: "#f0f2f5" },
                        ticks: {
                            color: "#94a3b8",
                            callback: (val) => Math.round(Number(val) || 0).toLocaleString("vi-VN") + "Tr"
                        }
                    }
                },
                plugins: {
                    legend: {
                        position: "top",
                        labels: {
                            usePointStyle: true,
                            pointStyle: "rectRounded",
                            boxWidth: 12,
                            font: { size: 11 }
                        }
                    },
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
        const pctSonKy = sumTongKy > 0 ? ((sumSonKy / sumTongKy) * 100).toFixed(1) : "0.0";
        const pctTbvsKy = sumTongKy > 0 ? Math.max(0, 100 - Number(pctSonKy)).toFixed(1) : "0.0";
        noteEl.style.cssText = "margin-top: 6px; font-size: 11.5px; color: #475569; display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 14px; text-align: center;";
        noteEl.innerHTML = `<span style="display:inline-flex;align-items:center;gap:4px;"><span style="display:inline-block;width:9px;height:9px;background:#3498db;border-radius:2px;"></span><b>% Sơn:</b> Tỷ trọng chi phí Ngành Sơn (${textKyNote}: <b style="color:#3498db;">${pctSonKy}%</b>)</span><span style="display:inline-flex;align-items:center;gap:4px;"><span style="display:inline-block;width:9px;height:9px;background:#e74c3c;border-radius:2px;"></span><b>% TBVS:</b> Tỷ trọng chi phí Ngành TBVS (${textKyNote}: <b style="color:#e74c3c;">${pctTbvsKy}%</b>)</span>`;
    }

    // 2. Biểu đồ tròn Cơ cấu Chi phí Vận chuyển (3 nhóm)
    const titlePie = document.getElementById("titleChartBcVcPie");
    if (titlePie) {
        titlePie.textContent =
            thangChon === "ALL"
                ? "Cơ cấu Chi phí Vận chuyển (Cả năm)"
                : `Cơ cấu Chi phí Vận chuyển (Tháng ${thangChon})`;
    }

    const layTongNhomTheoKy = (arr12) => {
        if (!Array.isArray(arr12)) return 0;
        if (thangChon === "ALL") {
            return arr12.reduce((a, b) => a + (Number(b) || 0), 0);
        }
        return Number(arr12[Number(thangChon) - 1] || 0);
    };

    const layBaNhomTuMaTran = (maTran) => {
        if (!maTran || !Array.isArray(maTran.danhMuc)) return [0, 0, 0];
        const byKey = {};
        maTran.danhMuc.forEach((c) => {
            byKey[c.key] = layTongNhomTheoKy(c.thang);
        });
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

                let pctSon = "0.0";
                let pctTbvs = "0.0";
                if (nganhChon === "Sơn") {
                    pctSon = "100.0";
                    pctTbvs = "0.0";
                } else if (nganhChon === "TBVS") {
                    pctSon = "0.0";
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
            data: {
                labels: pieLabels,
                datasets: [
                    {
                        data: pieValues,
                        backgroundColor: pieColors,
                        borderColor: "#ffffff",
                        borderWidth: 2
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: "bottom",
                        labels: {
                            usePointStyle: true,
                            pointStyle: "rectRounded",
                            boxWidth: 12,
                            font: { size: 11 }
                        }
                    },
                    tooltip: {
                        callbacks: {
                            label: (ctx) => {
                                const idx = ctx.dataIndex;
                                const val = Number(ctx.parsed) || 0;
                                const total = pieValues.reduce((a, b) => a + b, 0);
                                const pct = total > 0 ? ((val / total) * 100).toFixed(1) : "0.0";
                                const valSon = Number(pieSonValues[idx] || 0);
                                const valTbvs = Number(pieTbvsValues[idx] || 0);
                                const tongHai = valSon + valTbvs;
                                const pSon = nganhChon === "Sơn" ? "100.0" : nganhChon === "TBVS" ? "0.0" : tongHai > 0 ? ((valSon / tongHai) * 100).toFixed(1) : "0.0";
                                const pTbvs = nganhChon === "TBVS" ? "100.0" : nganhChon === "Sơn" ? "0.0" : tongHai > 0 ? Math.max(0, 100 - Number(pSon)).toFixed(1) : "0.0";
                                return `${ctx.label}: ${dinhDangTienVND(val)} (${pct}%) — Sơn: ${pSon}% | TBVS: ${pTbvs}%`;
                            }
                        }
                    },
                    datalabels: { display: false }
                }
            },
            plugins: [customDatalabelsPieVC]
        });
    }

    // 3. Biểu đồ cột đứng liền kề: Cơ cấu Chi phí theo 4 nhóm
    const titleBar4 = document.getElementById("titleChartBcVcBar4");
    if (titleBar4) {
        titleBar4.textContent =
            thangChon === "ALL"
                ? "Cơ cấu Chi phí theo 4 nhóm (Cả năm)"
                : `Cơ cấu Chi phí theo 4 nhóm (Tháng ${thangChon})`;
    }

    const layBonNhomTuMaTran = (maTran) => {
        if (!maTran || !Array.isArray(maTran.danhMuc)) return [0, 0, 0, 0];
        const byKey = {};
        maTran.danhMuc.forEach((c) => {
            byKey[c.key] = layTongNhomTheoKy(c.thang);
        });
        return [
            (byKey.thueXe || 0) + (byKey.luongTaiXe || 0) + (byKey.dangKiemBaoHiem || 0) + (byKey.suaChuaXe || 0),
            (byKey.nhienLieu || 0) + (byKey.phiCauDuong || 0),
            byKey.luongKm || 0,
            byKey.luongSanLuong || 0
        ];
    };

    const bar4Labels = ["Định phí", "Dầu / BOT", "Lương km", "Lương SL"];
    const bar4TongAll = [
        layTongNhomTheoKy(duLieuNam.thueXe) +
            layTongNhomTheoKy(duLieuNam.luongTaiXe) +
            layTongNhomTheoKy(duLieuNam.dangKiemBaoHiem) +
            layTongNhomTheoKy(duLieuNam.suaChuaXe),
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

    if (nganhChon === "Sơn") {
        bar4TbvsValues = [0, 0, 0, 0];
    } else if (nganhChon === "TBVS") {
        bar4SonValues = [0, 0, 0, 0];
    }

    const tongBonNhom = bar4TongAll.reduce((a, b) => a + b, 0);
    const bar4PctNhomNum = bar4TongAll.map((v) =>
        tongBonNhom > 0 ? Number(((v / tongBonNhom) * 100).toFixed(1)) : 0
    );

    const bar4SonPctCao = bar4PctNhomNum.map((pctNhom, idx) => {
        const valSon = Number(bar4SonValues[idx] || 0);
        const valTbvs = Number(bar4TbvsValues[idx] || 0);
        const tongHai = valSon + valTbvs;
        if (tongHai <= 0 || valSon <= 0) return 0;
        return Number(((valSon / tongHai) * pctNhom).toFixed(2));
    });

    const bar4TbvsPctCao = bar4PctNhomNum.map((pctNhom, idx) => {
        const valSon = Number(bar4SonValues[idx] || 0);
        const valTbvs = Number(bar4TbvsValues[idx] || 0);
        const tongHai = valSon + valTbvs;
        if (tongHai <= 0 || valTbvs <= 0) return 0;
        return Number(((valTbvs / tongHai) * pctNhom).toFixed(2));
    });

    const customDatalabelsBar4VC = {
        id: "customDatalabelsBar4VC",
        afterDatasetsDraw(chart) {
            const { ctx, scales: { y } } = chart;
            const metaSon = chart.getDatasetMeta(0);
            const metaTbvs = chart.getDatasetMeta(1);
            if (!metaSon?.data || !metaTbvs?.data) return;

            ctx.save();
            for (let i = 0; i < bar4Labels.length; i++) {
                const valSon = Number(bar4SonValues[i] || 0);
                const valTbvs = Number(bar4TbvsValues[i] || 0);
                const valAll = Number(bar4TongAll[i] || 0);
                const tongHai = valSon + valTbvs;

                let pctSon = "0.0";
                let pctTbvs = "0.0";
                if (nganhChon === "Sơn") {
                    pctSon = "100.0";
                    pctTbvs = "0.0";
                } else if (nganhChon === "TBVS") {
                    pctSon = "0.0";
                    pctTbvs = "100.0";
                } else if (tongHai > 0) {
                    pctSon = ((valSon / tongHai) * 100).toFixed(1);
                    pctTbvs = Math.max(0, 100 - Number(pctSon)).toFixed(1);
                }

                const barSon = metaSon.data[i];
                const barTbvs = metaTbvs.data[i];

                if (barSon && valSon > 0) {
                    const heightSon = Math.abs(barSon.base - barSon.y);
                    if (heightSon >= 16) {
                        ctx.fillStyle = "#ffffff";
                        ctx.font = "bold 9.5px Arial, sans-serif";
                        ctx.textAlign = "center";
                        ctx.textBaseline = "middle";
                        ctx.fillText(`${pctSon}%`, barSon.x, barSon.y + heightSon / 2);
                    }
                }

                if (barTbvs && valTbvs > 0) {
                    const heightTbvs = Math.abs(barTbvs.base - barTbvs.y);
                    if (heightTbvs >= 16) {
                        ctx.fillStyle = "#ffffff";
                        ctx.font = "bold 9.5px Arial, sans-serif";
                        ctx.textAlign = "center";
                        ctx.textBaseline = "middle";
                        ctx.fillText(`${pctTbvs}%`, barTbvs.x, barTbvs.y + heightTbvs / 2);
                    }
                }

                const yTop = Math.min(
                    barSon && valSon > 0 ? barSon.y : Infinity,
                    barTbvs && valTbvs > 0 ? barTbvs.y : Infinity
                );
                const xCenter = barSon ? barSon.x : (barTbvs ? barTbvs.x : 0);

                if (valAll > 0 && Number.isFinite(yTop)) {
                    const valTr = Math.round(valAll / 1000000).toLocaleString("vi-VN") + "tr";
                    const pctNhom = bar4PctNhomNum[i].toFixed(1).replace(".", ",");
                    ctx.fillStyle = "#1e293b";
                    ctx.font = "bold 10px Roboto, Arial, sans-serif";
                    ctx.textAlign = "center";
                    ctx.textBaseline = "bottom";
                    ctx.fillText(
                        `${valTr} (${pctNhom}%)`,
                        xCenter,
                        Math.min(yTop - 3, y.top + 10)
                    );
                }
            }
            ctx.restore();
        }
    };

    const ctxBar4 = document.getElementById("chartBcVcBar4")?.getContext("2d");
    if (ctxBar4) {
        if (chartVcBar4Instance) chartVcBar4Instance.destroy();
        chartVcBar4Instance = new Chart(ctxBar4, {
            type: "bar",
            data: {
                labels: bar4Labels,
                datasets: [
                    {
                        label: "Ngành Sơn",
                        data: bar4SonPctCao,
                        backgroundColor: "#3498db",
                        borderRadius: 0,
                        barPercentage: 1.0,
                        categoryPercentage: 1.0
                    },
                    {
                        label: "Ngành TBVS",
                        data: bar4TbvsPctCao,
                        backgroundColor: "#e74c3c",
                        borderRadius: 0,
                        barPercentage: 1.0,
                        categoryPercentage: 1.0
                    }
                ]
            },
            options: {
                indexAxis: "x",
                responsive: true,
                maintainAspectRatio: false,
                layout: {
                    padding: { right: 8, top: 18 }
                },
                scales: {
                    x: {
                        stacked: true,
                        grid: { display: false },
                        ticks: {
                            color: "#1e293b",
                            font: { size: 11.5, weight: "bold" }
                        }
                    },
                    y: {
                        stacked: true,
                        beginAtZero: true,
                        grace: "20%",
                        grid: { color: "#f0f2f5" },
                        ticks: {
                            color: "#94a3b8",
                            callback: (val) => `${Number(val || 0).toFixed(0)}%`
                        }
                    }
                },
                plugins: {
                    legend: {
                        position: "top",
                        labels: {
                            usePointStyle: true,
                            pointStyle: "rectRounded",
                            boxWidth: 12,
                            font: { size: 11 }
                        }
                    },
                    tooltip: {
                        callbacks: {
                            label: (ctx) => {
                                const idx = ctx.dataIndex;
                                const valVnd = ctx.datasetIndex === 0 ? bar4SonValues[idx] : bar4TbvsValues[idx];
                                const tongHai = (bar4SonValues[idx] || 0) + (bar4TbvsValues[idx] || 0);
                                const pctTrongNhom = tongHai > 0 ? ((valVnd / tongHai) * 100).toFixed(1) : "0.0";
                                const pctTong = tongBonNhom > 0 ? ((valVnd / tongBonNhom) * 100).toFixed(1) : "0.0";
                                return `${ctx.dataset.label}: ${dinhDangTienVND(valVnd)} (${pctTrongNhom}% nhóm | ${pctTong}% tổng)`;
                            }
                        }
                    },
                    datalabels: { display: false }
                }
            },
            plugins: [customDatalabelsBar4VC]
        });
    }
}

// =========================================================================
// NÚT XUẤT PDF & XUẤT XLSX (3 KHỐI BẢNG TRONG 1 SHEET)
// =========================================================================
function ganNutXuatPdfVaExcelVC() {
    const btnTai = document.getElementById("btnTaiBaoCaoVC");
    if (!btnTai || !btnTai.parentNode) return;

    if (!document.getElementById("btnXuatPdfBaoCaoVC")) {
        const btnPdf = document.createElement("button");
        btnPdf.id = "btnXuatPdfBaoCaoVC";
        btnPdf.type = "button";
        btnPdf.title = "In / Xuất PDF Bảng Chi Phí Vận Chuyển";
        btnPdf.innerHTML = '<i class="fa-solid fa-file-pdf"></i> PDF';
        btnPdf.style.cssText =
            "padding: 8px 12px; border: none; border-radius: 8px; background: #dc2626; color: #fff; font-size: 12.5px; font-weight: 700; cursor: pointer; white-space: nowrap; display: inline-flex; align-items: center; gap: 5px; margin-left: 6px;";
        btnPdf.addEventListener("click", () => window.xuatPdfBaoCaoVC());
        btnTai.parentNode.insertBefore(btnPdf, btnTai.nextSibling);
    }

    const anchorBtn = document.getElementById("btnXuatPdfBaoCaoVC") || btnTai;
    if (!document.getElementById("btnXuatExcelBaoCaoVC")) {
        const btnXlsx = document.createElement("button");
        btnXlsx.id = "btnXuatExcelBaoCaoVC";
        btnXlsx.type = "button";
        btnXlsx.title = "Xuất Excel (.xlsx) 3 Bảng Chi Phí Vận Chuyển trong 1 Sheet";
        btnXlsx.innerHTML = '<i class="fa-solid fa-file-excel"></i> XLSX';
        btnXlsx.style.cssText =
            "padding: 8px 12px; border: none; border-radius: 8px; background: #15803d; color: #fff; font-size: 12.5px; font-weight: 700; cursor: pointer; white-space: nowrap; display: inline-flex; align-items: center; gap: 5px; margin-left: 6px;";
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
        script.onload = () => {
            if (window.ExcelJS) resolve(window.ExcelJS);
            else reject(new Error("Không khởi tạo được ExcelJS."));
        };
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

    const rowsHtml = danhMuc
        .map((cat) => {
            const sumRow = cat.thang.reduce((a, b) => a + b, 0);
            const tyTrong = tongCaNam > 0 ? ((sumRow / tongCaNam) * 100).toFixed(1) + "%" : "0.0%";
            let cols = "";
            for (let m = 0; m < 12; m++) {
                const cls = m === colHighlight ? "txt-right num-cell col-active" : "txt-right num-cell";
                cols += `<td class="${cls}">${dinhDangSoBang(cat.thang[m])}</td>`;
            }
            return `
                <tr>
                    <td class="txt-left">${cat.ten}</td>
                    ${cols}
                    <td class="txt-right num-cell" style="font-weight:bold;">${dinhDangSoBang(sumRow)}</td>
                    <td class="txt-right num-cell">${tyTrong}</td>
                </tr>
            `;
        })
        .join("");

    let colsDinhPhi = "";
    let colsBienPhi = "";
    let colsTong = "";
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
                        <th style="width: 5.6%;">T1</th>
                        <th style="width: 5.6%;">T2</th>
                        <th style="width: 5.6%;">T3</th>
                        <th style="width: 5.6%;">T4</th>
                        <th style="width: 5.6%;">T5</th>
                        <th style="width: 5.6%;">T6</th>
                        <th style="width: 5.6%;">T7</th>
                        <th style="width: 5.6%;">T8</th>
                        <th style="width: 5.6%;">T9</th>
                        <th style="width: 5.6%;">T10</th>
                        <th style="width: 5.6%;">T11</th>
                        <th style="width: 5.6%;">T12</th>
                        <th style="width: 6.8%;">TỔNG CỘNG</th>
                        <th style="width: 4.2%;">TỶ TRỌNG</th>
                    </tr>
                </thead>
                <tbody>
                    ${rowsHtml}
                    <tr class="row-sub-total">
                        <td class="txt-left">CỘNG ĐỊNH PHÍ</td>
                        ${colsDinhPhi}
                        <td class="txt-right num-cell">${dinhDangSoBang(tongDinhPhiNam)}</td>
                        <td class="txt-right num-cell">${pctDinhPhiNam}</td>
                    </tr>
                    <tr class="row-sub-total">
                        <td class="txt-left">CỘNG BIẾN PHÍ</td>
                        ${colsBienPhi}
                        <td class="txt-right num-cell">${dinhDangSoBang(tongBienPhiNam)}</td>
                        <td class="txt-right num-cell">${pctBienPhiNam}</td>
                    </tr>
                    <tr class="row-total">
                        <td class="txt-left">${labelTongCong}</td>
                        ${colsTong}
                        <td class="txt-right num-cell">${dinhDangSoBang(tongCaNam)}</td>
                        <td class="txt-right num-cell">${tongCaNam > 0 ? "100%" : "0.0%"}</td>
                    </tr>
                </tbody>
            </table>
        </div>
    `;
}

export async function xuatPdfBaoCaoVC() {
    const btnPdf = document.getElementById("btnXuatPdfBaoCaoVC");
    const oldHtml = btnPdf ? btnPdf.innerHTML : "";
    if (btnPdf) {
        btnPdf.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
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

        const labelNganh =
            nganhChon === "Sơn"
                ? "NGÀNH SƠN"
                : nganhChon === "TBVS"
                  ? "NGÀNH THIẾT BỊ VỆ SINH (TBVS)"
                  : "TẤT CẢ NGÀNH (SƠN + TBVS)";
        const labelXe =
            xeChon === "ALL"
                ? "TẤT CẢ XE"
                : `XE ${cacheDanhSachXe?.get(chuanHoaBienSo(xeChon)) || xeChon}`;
        const labelKy =
            thangChon === "ALL"
                ? `NĂM ${nam}`
                : `THÁNG ${String(thangChon).padStart(2, "0")}/${nam}`;

        const bangChinhHtml = taoHtmlBangPdfVC(
            `BÁO CÁO TỔNG HỢP CHI PHÍ VẬN CHUYỂN ${labelKy} — ${labelNganh} (${labelXe})`,
            chinh,
            colHighlight,
            "TỔNG CỘNG CHI PHÍ VẬN CHUYỂN",
            false
        );
        const bangSonHtml = taoHtmlBangPdfVC(
            `BÁO CÁO CHI PHÍ VẬN CHUYỂN ${labelKy} — NGÀNH SƠN (${labelXe})`,
            son,
            colHighlight,
            "TỔNG CỘNG VẬN CHUYỂN — NGÀNH SƠN",
            true
        );
        const bangTbvsHtml = taoHtmlBangPdfVC(
            `BÁO CÁO CHI PHÍ VẬN CHUYỂN ${labelKy} — NGÀNH THIẾT BỊ VỆ SINH (TBVS) (${labelXe})`,
            tbvs,
            colHighlight,
            "TỔNG CỘNG VẬN CHUYỂN — NGÀNH TBVS",
            true
        );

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
                <div class="company-header">
                    CÔNG TY CỔ PHẦN VẬT TƯ HẬU GIANG<br>
                    BỘ PHẬN VẬN CHUYỂN & LOGISTICS
                </div>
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
    const headers = [
        "HẠNG MỤC CHI PHÍ",
        "T1", "T2", "T3", "T4", "T5", "T6",
        "T7", "T8", "T9", "T10", "T11", "T12",
        "TỔNG CỘNG",
        "TỶ TRỌNG"
    ];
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
        btnXlsx.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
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
        const labelXe = xeChon === "ALL" ? "TẤT CẢ XE" : `XE ${cacheDanhSachXe?.get(chuanHoaBienSo(xeChon)) || xeChon}`;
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
            { width: 17 },
            { width: 11 }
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
        const xeSlug = xeChon === "ALL" ? "TatCaXe" : chuanHoaBienSo(xeChon);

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

window.khoiChayBaoCaoVanChuyen = async function (batBuocTaiLai = false) {
    khoiTaoBoLocNamVC();
    ganNutXuatPdfVaExcelVC();

    if (!daKhoiTaoSuKienVC) {
        document.getElementById("bcVcNam")?.addEventListener("change", () => xuLyDoiNamHoacXeVC(false));
        document.getElementById("bcVcThang")?.addEventListener("change", () => {
            const nam = Number(document.getElementById("bcVcNam")?.value || new Date().getFullYear());
            const xeChon = document.getElementById("bcVcXe")?.value || "ALL";
            const xeKey = xeChon !== "ALL" ? chuanHoaBienSo(xeChon) : "ALL";
            const nganhChon = chuanHoaNganhVC(nganhHienTai);

            const dlAll = cacheBaoCaoVC.get(`${nam}_${xeKey}_All`);
            const dlSon = cacheBaoCaoVC.get(`${nam}_${xeKey}_Sơn`);
            const dlTbvs = cacheBaoCaoVC.get(`${nam}_${xeKey}_TBVS`);

            if (dlAll && dlSon && dlTbvs) {
                const duLieuBaNganh = {
                    all: tongHopMaTranVC(dlAll),
                    son: tongHopMaTranVC(dlSon),
                    tbvs: tongHopMaTranVC(dlTbvs)
                };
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

    const dsXeMap = await taiDanhSachXeVC(batBuocTaiLai);
    capNhatDropdownXeVC(dsXeMap);
    await xuLyDoiNamHoacXeVC(batBuocTaiLai);
};

window.xuatPdfBaoCaoVC = xuatPdfBaoCaoVC;
window.xuatExcelBaoCaoVC = xuatExcelBaoCaoVC;
