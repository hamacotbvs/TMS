import { collection, doc, setDoc, query, where, orderBy, limit, getDocs } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const db = window.db;

function layNgayMocNhienLieu() {
    const inputNgayDo = document.getElementById("nlNgayDo");
    if (inputNgayDo && inputNgayDo.value) {
        return inputNgayDo.value.trim();
    }
    return new Date().toISOString().slice(0, 10);
}

function parseNgayTaoHeThongMs(ngayTaoHeThong) {
    if (!ngayTaoHeThong || typeof ngayTaoHeThong !== "string") return 0;
    const match = ngayTaoHeThong.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2}):(\d{2})$/);
    if (!match) {
        const parsed = Date.parse(ngayTaoHeThong);
        return Number.isNaN(parsed) ? 0 : parsed;
    }
    const dd = Number(match[1]);
    const mm = Number(match[2]);
    const yyyy = Number(match[3]);
    const hh = Number(match[4]);
    const mi = Number(match[5]);
    const ss = Number(match[6]);
    return new Date(yyyy, mm - 1, dd, hh, mi, ss).getTime() || 0;
}

function soSanhBanGhiCungNgay(a, b) {
    if (a.taoMs !== b.taoMs) {
        return a.taoMs - b.taoMs;
    }
    if (a.id !== b.id) {
        return a.id < b.id ? -1 : 1;
    }
    return 0;
}

function khoiTaoMacDinhNhienLieu() {
    const inputNgayDo = document.getElementById("nlNgayDo");
    if (inputNgayDo && !inputNgayDo.value) {
        inputNgayDo.value = new Date().toISOString().slice(0, 10);
    }
    if (inputNgayDo && !inputNgayDo.dataset.boundGoiY) {
        inputNgayDo.addEventListener("change", () => {
            window.goiYDonGiaGanNhat();
        });
        inputNgayDo.dataset.boundGoiY = "1";
    }
    window.tinhThanhTienNhienLieu();
    window.goiYDonGiaGanNhat();
}

function chuanHoaSoNhap(val, choPhepThapPhan = true) {
    if (val === undefined || val === null) return "";
    let s = String(val).replace(/,/g, ".");
    if (choPhepThapPhan) {
        s = s.replace(/[^0-9.]/g, "");
        const firstDot = s.indexOf(".");
        if (firstDot !== -1) {
            s = s.slice(0, firstDot + 1) + s.slice(firstDot + 1).replace(/\./g, "");
        }
    } else {
        s = s.replace(/[^0-9]/g, "");
    }
    return s;
}

function dinhDangHangNghin(so) {
    const num = Number(so) || 0;
    return num.toLocaleString("vi-VN") + " đ";
}

function dinhDangNgayGioHeThong(nowDate = new Date()) {
    const dd = String(nowDate.getDate()).padStart(2, "0");
    const mm = String(nowDate.getMonth() + 1).padStart(2, "0");
    const yyyy = String(nowDate.getFullYear());
    const hh = String(nowDate.getHours()).padStart(2, "0");
    const mi = String(nowDate.getMinutes()).padStart(2, "0");
    const ss = String(nowDate.getSeconds()).padStart(2, "0");
    return `${dd}/${mm}/${yyyy} ${hh}:${mi}:${ss}`;
}

function taoDocIdNhienLieu(ngayDo, bienSo, nowDate = new Date()) {
    const hh = String(nowDate.getHours()).padStart(2, "0");
    const mm = String(nowDate.getMinutes()).padStart(2, "0");
    const ss = String(nowDate.getSeconds()).padStart(2, "0");
    const bienSoClean = String(bienSo || "").trim().replace(/\s+/g, "");
    return `${ngayDo}_${bienSoClean}_${hh}:${mm}:${ss}`;
}

function chonBanGhiPhuHop(docsSnap, ngayMoc) {
    let bestCungNgay = null;
    let bestTruocNgay = null;

    docsSnap.forEach((d) => {
        const data = d.data() || {};
        const donGia = Number(data.donGia) || 0;
        const ngayDo = String(data.ngayDo || "").trim();
        if (donGia <= 0 || !ngayDo) return;
        if (ngayMoc && ngayDo > ngayMoc) return;

        const taoMs = parseNgayTaoHeThongMs(data.ngayTaoHeThong);
        const item = { id: d.id, ngayDo, taoMs, data };

        if (ngayMoc && ngayDo === ngayMoc) {
            if (!bestCungNgay || soSanhBanGhiCungNgay(item, bestCungNgay) > 0) {
                bestCungNgay = item;
            }
        } else if (!bestTruocNgay) {
            bestTruocNgay = item;
        } else if (item.ngayDo !== bestTruocNgay.ngayDo) {
            if (item.ngayDo > bestTruocNgay.ngayDo) {
                bestTruocNgay = item;
            }
        } else if (soSanhBanGhiCungNgay(item, bestTruocNgay) > 0) {
            bestTruocNgay = item;
        }
    });

    if (bestCungNgay) return bestCungNgay.data;
    return bestTruocNgay ? bestTruocNgay.data : null;
}

window.apDungDonGiaGoiY = function (donGia) {
    const donGiaInput = document.getElementById("nlDonGia");
    if (!donGiaInput || !donGia) return;
    donGiaInput.value = String(Math.round(Number(donGia)));
    window.tinhThanhTienNhienLieu();
};

function hienThiGoiYDonGia(banGhi) {
    const labelGoiY = document.getElementById("goiYDonGiaNl");
    if (!labelGoiY) return;

    if (banGhi && Number(banGhi.donGia) > 0) {
        const dg = Math.round(Number(banGhi.donGia));
        const ngayText = banGhi.ngayDo ? banGhi.ngayDo.split("-").reverse().join("/") : "";
        const datePart = ngayText ? ` (${ngayText})` : "";

        labelGoiY.innerHTML = `Gợi ý${datePart}: <a href="javascript:void(0)" onclick="apDungDonGiaGoiY(${dg})" title="Bấm để dùng đơn giá này" style="color:#16a34a; font-weight:700; text-decoration:underline;">${dg.toLocaleString("vi-VN")} đ</a>`;
    } else {
        labelGoiY.textContent = "";
    }
}

window.goiYDonGiaGanNhat = async function () {
    const labelGoiY = document.getElementById("goiYDonGiaNl");
    if (!labelGoiY || !db) return;

    const ngayMoc = layNgayMocNhienLieu();

    try {
        const qCungNgay = query(
            collection(db, "NHIENLIEU"),
            where("ngayDo", "==", ngayMoc),
            limit(25)
        );
        const snapCungNgay = await getDocs(qCungNgay);
        const banGhiCungNgay = chonBanGhiPhuHop(snapCungNgay, ngayMoc);
        if (banGhiCungNgay) {
            hienThiGoiYDonGia(banGhiCungNgay);
            return;
        }

        const qDoNguoc = query(
            collection(db, "NHIENLIEU"),
            where("ngayDo", "<=", ngayMoc),
            orderBy("ngayDo", "desc"),
            limit(30)
        );
        const snapDoNguoc = await getDocs(qDoNguoc);
        const banGhi = chonBanGhiPhuHop(snapDoNguoc, ngayMoc);
        hienThiGoiYDonGia(banGhi);
    } catch (err) {
        try {
            const snapFallback = await getDocs(query(collection(db, "NHIENLIEU"), limit(50)));
            const banGhi = chonBanGhiPhuHop(snapFallback, ngayMoc);
            hienThiGoiYDonGia(banGhi);
        } catch (err2) {
            console.warn("Không lấy được đơn giá gợi ý:", err2);
        }
    }
};

window.tinhThanhTienNhienLieu = function () {
    const soLitInput = document.getElementById("nlSoLit");
    const donGiaInput = document.getElementById("nlDonGia");
    const soTienInput = document.getElementById("nlSoTien");
    if (!soLitInput || !donGiaInput || !soTienInput) return;

    const cleanLit = chuanHoaSoNhap(soLitInput.value, true);
    if (soLitInput.value !== cleanLit) {
        soLitInput.value = cleanLit;
    }

    const cleanDonGia = chuanHoaSoNhap(donGiaInput.value, false);
    if (donGiaInput.value !== cleanDonGia) {
        donGiaInput.value = cleanDonGia;
    }

    const soLit = parseFloat(cleanLit) || 0;
    const donGia = parseFloat(cleanDonGia) || 0;
    const thanhTien = soLit > 0 && donGia > 0 ? Math.round(soLit * donGia) : 0;

    soTienInput.dataset.raw = String(thanhTien);
    soTienInput.value = dinhDangHangNghin(thanhTien);
};

window.luuNhienLieuVaoFirebase = async function () {
    const nutBam = document.getElementById("btnLuuNhienLieu");
    if (nutBam && nutBam.disabled) return;

    const ngayDo = document.getElementById("nlNgayDo")?.value || "";
    const bienSo = document.getElementById("nlBienSo")?.value.trim() || "";
    const soLitRaw = document.getElementById("nlSoLit")?.value;
    const donGiaRaw = document.getElementById("nlDonGia")?.value;
    const soTienInput = document.getElementById("nlSoTien");
    const ghiChu = document.getElementById("nlGhiChu")?.value.trim() || "";

    const soLit = parseFloat(chuanHoaSoNhap(soLitRaw, true)) || 0;
    const donGia = parseFloat(chuanHoaSoNhap(donGiaRaw, false)) || 0;
    const soTien = soTienInput?.dataset.raw !== undefined
        ? (parseFloat(soTienInput.dataset.raw) || 0)
        : Math.round(soLit * donGia);

    if (!ngayDo) {
        alert("Vui lòng chọn Ngày đổ nhiên liệu!");
        return;
    }
    if (!bienSo) {
        alert("Vui lòng chọn Phương tiện!");
        return;
    }
    if (soLit <= 0) {
        alert("Vui lòng nhập Số lít đổ lớn hơn 0!");
        return;
    }

    const parts = ngayDo.split("-");
    const namNum = Number(parts[0]) || new Date().getFullYear();
    const thangNum = Number(parts[1]) || (new Date().getMonth() + 1);

    if (nutBam) {
        nutBam.disabled = true;
        nutBam.style.opacity = "0.6";
        nutBam.style.cursor = "not-allowed";
        nutBam.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Đang lưu nhiên liệu...`;
    }

    try {
        const now = new Date();
        const docId = taoDocIdNhienLieu(ngayDo, bienSo, now);

        const duLieuNhienLieu = {
            ngayDo: ngayDo,
            bienSo: bienSo,
            soLit: soLit,
            donGia: donGia,
            soTien: soTien,
            nam: namNum,
            thang: thangNum,
            ghiChu: ghiChu,
            ngayTaoHeThong: dinhDangNgayGioHeThong(now)
        };

        await setDoc(doc(collection(db, "NHIENLIEU"), docId), duLieuNhienLieu);

        if (nutBam) {
            nutBam.style.background = "#15803d";
            nutBam.innerHTML = `<i class="fa-solid fa-circle-check"></i> Đã lưu (${soLit} lít - ${bienSo})`;
        }

        document.getElementById("nlSoLit").value = "";
        document.getElementById("nlDonGia").value = "";
        if (soTienInput) {
            soTienInput.dataset.raw = "0";
            soTienInput.value = dinhDangHangNghin(0);
        }
        document.getElementById("nlGhiChu").value = "";
        window.goiYDonGiaGanNhat();

        await new Promise((resolve) => setTimeout(resolve, 1500));
    } catch (error) {
        console.error("Lỗi lưu collection NHIENLIEU:", error);
        alert("Lỗi khi lưu lần đổ nhiên liệu: " + error.message);
    } finally {
        if (nutBam) {
            nutBam.disabled = false;
            nutBam.style.opacity = "1";
            nutBam.style.background = "#16a34a";
            nutBam.style.cursor = "pointer";
            nutBam.innerHTML = `<i class="fa-solid fa-gas-pump"></i> Lưu lần đổ nhiên liệu`;
        }
    }
};

document.addEventListener("DOMContentLoaded", khoiTaoMacDinhNhienLieu);
