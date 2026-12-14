<!DOCTYPE html>
<html lang="vi">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">
    <title>HAMACO-TMS</title>
    <link rel="icon" type="image/png" href="logo.png">
    <link rel="apple-touch-icon" href="logo.png">
    <link href="https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
    <script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/chartjs-plugin-datalabels@2.2.0"></script>
    <script src="https://cdn.jsdelivr.net/npm/chartjs-chart-matrix"></script>
    <script src="https://cdn.jsdelivr.net/npm/chartjs-chart-matrix@2.0.1/dist/chartjs-chart-matrix.min.js"></script>
    <!-- Liên kết file CSS tách rời -->
    <link rel="stylesheet" href="style.css">
    <style>
        .vung-bieu-do-ba-ngang {
            display: flex;
            flex-direction: row;
            align-items: stretch;
            gap: 12px;
            margin-bottom: 14px;
            width: 100%;
        }
        .vung-bieu-do-ba-ngang > .KHUNG-CON-TRONG-TAB {
            min-width: 0;
            box-sizing: border-box;
        }
        .vung-bieu-do-ba-ngang .bieu-do-cot-45 {
            flex: 0 0 calc(45% - 8px);
        }
        .vung-bieu-do-ba-ngang .bieu-do-tron-20 {
            flex: 0 0 calc(20% - 8px);
        }
        .vung-bieu-do-ba-ngang .bieu-do-thanh-35 {
            flex: 0 0 calc(35% - 8px);
        }
        @media (max-width: 1024px) {
            .vung-bieu-do-ba-ngang {
                flex-direction: column;
            }
            .vung-bieu-do-ba-ngang .bieu-do-cot-45,
            .vung-bieu-do-ba-ngang .bieu-do-tron-20,
            .vung-bieu-do-ba-ngang .bieu-do-thanh-35 {
                flex: 1 1 auto;
                width: 100%;
            }
        }
        .thanh-tab-menu-tren {
            display: flex;
            align-items: stretch;
            width: 100%;
            background: #ffffff;
            border-bottom: 1px solid #e2e8f0;
            box-shadow: 0 2px 6px rgba(15, 23, 42, 0.04);
            overflow-x: auto;
            scrollbar-width: none;
        }
        .thanh-tab-menu-tren::-webkit-scrollbar {
            display: none;
        }
        .thanh-tab-menu-tren .nut-tab-tren {
            flex: 1;
            min-width: 0;
            padding: 11px 5px;
            background: transparent;
            border: none;
            border-bottom: 3px solid transparent;
            color: #64748b;
            font-size: 10.5px;
            font-weight: 500;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 3px;
            white-space: nowrap;
            transition: color 0.18s ease, border-color 0.18s ease, background-color 0.18s ease;
        }
        .thanh-tab-menu-tren .nut-tab-tren:hover {
            color: #0082C8;
            background: #f8fafc;
        }
        .thanh-tab-menu-tren .nut-tab-tren.active {
            color: #0082C8;
            font-weight: 700;
            border-bottom-color: #0082C8;
            background: #f0f9ff;
        }
        .thanh-tab-menu-tren.co-nut-reset {
            padding-right: 48px;
        }
        .the-phi-tinh-item {
            background: #ffffff;
            border: 1px solid #e2e8f0;
            border-radius: 10px;
            padding: 10px 12px;
            display: flex;
            flex-direction: column;
            gap: 4px;
            box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04);
        }
        .the-phi-tinh-hang-tren {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 8px;
            font-size: 12px;
            font-weight: 700;
            color: #0f172a;
        }
        .the-phi-tinh-chi-tiet {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 8px;
            font-size: 11.5px;
            color: #475569;
            flex-wrap: wrap;
        }
        .bo-loc-phi-tinh-grid {
            display: flex;
            flex-direction: row;
            flex-wrap: nowrap;
            align-items: center;
            gap: 5px;
            margin-bottom: 10px;
            width: 100%;
        }
        .bo-loc-phi-tinh-thang {
            flex: 0 0 auto;
        }
        .bo-loc-phi-tinh-vaitro {
            flex: 0 0 108px;
            min-width: 0;
        }
        .bo-loc-phi-tinh-nhanvien {
            flex: 1 1 0;
            min-width: 0;
        }
        .bo-loc-phi-tinh-grid .hop-chon-thang-vc {
            height: 34px;
            padding: 0 7px;
            display: inline-flex;
            align-items: center;
            gap: 4px;
            box-sizing: border-box;
        }
        .bo-loc-phi-tinh-grid select {
            width: 100%;
            min-width: 0;
            height: 34px;
            padding: 5px 6px;
            border: 1px solid #cbd5e1;
            border-radius: 8px;
            font-size: 11.5px;
            font-weight: 600;
            background: #ffffff;
            color: #1e293b;
            box-sizing: border-box;
        }
        .nut-tai-phi-tinh {
            height: 34px;
            padding: 0 9px;
            border: none;
            border-radius: 8px;
            background: #7c3aed;
            color: #ffffff;
            font-size: 11.5px;
            font-weight: 700;
            cursor: pointer;
            white-space: nowrap;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 4px;
            flex: 0 0 auto;
        }
        .nut-in-pdf-phi-tinh {
            width: 34px;
            height: 34px;
            padding: 0;
            border: none;
            border-radius: 8px;
            background: #dc2626;
            color: #ffffff;
            font-size: 13px;
            font-weight: 700;
            cursor: pointer;
            white-space: nowrap;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            flex: 0 0 auto;
        }
        .hang-tong-phi-tinh {
            border-bottom: 2px solid #e2e8f0;
            padding-bottom: 8px;
            margin-bottom: 10px;
            margin-top: 0;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            flex-wrap: wrap;
        }
        .tong-vai-tro-phi-tinh-nhom {
            display: inline-flex;
            align-items: center;
            gap: 10px;
            font-size: 11.5px;
            font-weight: 700;
            flex-wrap: wrap;
        }
        #danhSachXemPhiTinh {
            display: flex;
            flex-direction: column;
            gap: 8px;
            min-height: 360px;
            height: calc(100dvh - 245px);
            max-height: none;
            overflow-y: auto;
        }
        @media (max-width: 640px) {
            .bo-loc-phi-tinh-grid {
                gap: 4px;
            }
            .bo-loc-phi-tinh-vaitro {
                flex: 0 0 88px;
            }
            .bo-loc-phi-tinh-grid .hop-chon-thang-vc {
                padding: 0 5px;
            }
            .bo-loc-phi-tinh-grid select {
                padding: 5px 4px;
                font-size: 11px;
            }
            .nut-tai-phi-tinh {
                padding: 0 7px;
                font-size: 11px;
            }
            #danhSachXemPhiTinh {
                min-height: 320px;
                height: calc(100dvh - 235px);
            }
        }
    </style>
</head>
<body>
    <div class="KHUNG-CAC-TAB">
        <!--TRANG CHỦ-->
        <div id="home" class="trang-content active">
            <div class="KHUNG-TAO-KHOANG-CACH-VIEN-DT">
                <button onclick="moLichSuChiPhi()" class="btn-history"> <i class="fa-solid fa-clock-rotate-left"></i> Xem lịch sử chi phí </button>
                <div id="modalLichSu" class="modal-hidden">
                    <div class="modal-content">
                        <div class="modal-header-custom">
                            <button class="nut-dong-modal" onclick="dongModal()">&times;</button>
                            <h3 class="modal-tieu-de">💸 CHI PHÍ KHO</h3>
                            <div class="bo-chon-thang">
                                <span id="labelThangNam">--/----</span>
                                <input type="month" id="inputThangAn" class="o-lich-an-giao-dien">
                            </div>
                        </div>
                        <div class="cost-comparison-container" style="margin-bottom: 1px; padding: 8px; background: #f8fafc; border-radius: 0 0 20px 20px;">
                            <div style="display: flex; justify-content: space-between; margin-bottom: 6px; font-size: 13px; font-weight: bold;">
                                <span style="color: #2563eb;">Kho: <span id="lblTongPhiKho">0 trđ</span></span>
                                <div style="text-align: center; margin-bottom: 1px; font-size: 13px; font-weight: bold;">
                                    <span>TỔNG CHI PHÍ: <span id="lblTongCong">0 trđ</span></span>
                                </div>
                                <span style="color: #dc2626;">Logistics: <span id="lblTongPhiLogistics">0 trđ</span></span>
                            </div>
                            <div style="display: flex; height: 12px; background: #e2e8f0; border-radius: 6px; overflow: hidden; box-shadow: inset 0 1px 2px rgba(0,0,0,0.05);">
                                <div id="barPhiKho" style="height: 12px; background: transparent; border-radius: 6px 0 0 6px; width: 50%; position: relative; transition: width 0.3s; box-sizing: border-box;">
                                    <div id="subBarKhoSon" style="height: 6px !important; background: #1d4ed8; position: absolute; top: 50%; left: 4px; transform: translateY(-50%); border-radius: 3px; box-sizing: border-box;"></div>
                                    <div id="subBarKhoTBVS" style="height: 6px !important; background: #93c5fd; position: absolute; top: 50%; transform: translateY(-50%); border-radius: 3px; box-sizing: border-box;"></div>
                                </div>
                                <div id="barPhiLogistics" style="height: 12px; background: transparent; border-radius: 0 6px 6px 0; width: 50%; position: relative; transition: width 0.3s; box-sizing: border-box;">
                                    <div id="subBarLogisticsSon" style="height: 6px !important; background: #c2410c; position: absolute; top: 50%; left: 4px; transform: translateY(-50%); border-radius: 3px; box-sizing: border-box;"></div>
                                    <div id="subBarLogisticsTBVS" style="height: 6px !important; background: #fa9797; position: absolute; top: 50%; transform: translateY(-50%); border-radius: 3px; box-sizing: border-box;"></div>
                                </div>
                            </div>
                            <div style="display: flex; justify-content: space-between; font-size: 11px; padding: 0 2px;">
                                <div>
                                    <span style="color: #1d4ed8; font-weight: 500;">Sơn: <span id="lblSonKho">0 trđ</span></span> |
                                    <span style="color: #93c5fd; font-weight: 500;">TBVS: <span id="lblTbvsKho">0 trđ</span></span>
                                </div>
                                <div style="text-align: right;">
                                    <span style="color: #c2410c; font-weight: 500;">Sơn: <span id="lblSonLogistics">0 trđ</span></span> |
                                    <span style="color: #fa9797; font-weight: 500;">TBVS: <span id="lblTbvsLogistics">0 trđ</span></span>
                                </div>
                            </div>
                        </div>
                        <div style="text-align: center; font-size: 12px; font-weight: bold; color: #64748b; margin-top: 10px; margin-bottom: 8px; text-transform: uppercase; letter-spacing: 0.5px;">
                            Chi tiết các khoản phát sinh
                        </div>
                        <div id="danhSachLichSu"></div>
                    </div>
                </div>
            </div>
        </div>
        <!--BÁO CÁO (3 TAB CON: SẢN LƯỢNG & DOANH THU | CHI PHÍ VẬN CHUYỂN | CHI PHÍ KHO)-->
        <div id="bao-cao" class="trang-content">
            <!-- THANH TAB KIỂU MENU TRÊN (ĐỒNG BỘ VỚI MENU VẬN CHUYỂN) -->
            <div class="thanh-tab-menu-tren">
                <button id="tabBtnBaoCaoSLDT" type="button" class="nut-tab-tren active" onclick="chuyenTabBaoCao('sldt')">
                    SẢN LƯỢNG & DOANH THU
                </button>
                <button id="tabBtnBaoCaoVC" type="button" class="nut-tab-tren" onclick="chuyenTabBaoCao('van-chuyen')">
                    CHI PHÍ VẬN CHUYỂN
                </button>
                <button id="tabBtnBaoCaoKho" type="button" class="nut-tab-tren" onclick="chuyenTabBaoCao('kho')">
                    CHI PHÍ KHO
                </button>
            </div>
            <!-- TAB CON 1: BÁO CÁO SẢN LƯỢNG & DOANH THU (GIỮ NGUYÊN CODE CŨ) -->
            <div id="panelBaoCaoSLDT" class="KHUNG-TAO-KHOANG-CACH-VIEN-DT">
                <div class="nut-treo-ngay-thang-nam">
                    <span id="hienNgayThang" class="dong-ngay-thang">7/7</span>
                    <span id="hienNam" class="dong-nam">2026</span>
                    <input type="date" id="ngayHienHanh" class="o-lich-an-giao-dien">
                </div>
                <div class="nut-treo-loc-nganh">
                    <select id="boLocNganh">
                        <option value="All">All</option>
                        <option value="TBVS">TBVS</option>
                        <option value="Sơn">Sơn</option>
                    </select>
                </div>
                <div class="vung-bieu-do-doi-ngang">
                    <div class="KHUNG-CON-TRONG-TAB" style="position: relative; min-height: 250px;">
                        <h2 class="tieu-de-bieu-do" id="tieuDeBieuDoSanLuongGiaoHang">Sản lượng giao hàng năm</h2>
                        <div id="loading" class="loading-box"><i class="fa-solid fa-spinner"></i> Đang kết nối dữ liệu từ server...</div>
                        <div class="vung-bieu-do">
                            <canvas id="bieuDoSanLuongGiaoHang"></canvas>
                        </div>
                    </div>
                    <div class="KHUNG-CON-TRONG-TAB" style="position: relative; min-height: 250px;">
                        <h2 class="tieu-de-bieu-do" id="tieuDeBieuDoDoanhThuGiaoHang">Doanh thu giao hàng năm</h2>
                        <div class="vung-bieu-do">
                            <canvas id="bieuDoDoanhThuGiaoHang"></canvas>
                        </div>
                    </div>
                </div>
                <div class="vung-bieu-do-doi-ngang">
                    <div class="KHUNG-CON-TRONG-TAB" style="position: relative; min-height: 250px;">
                        <h2 class="tieu-de-bieu-do" id="tieuDeNhiet">Sản lượng giao hàng theo vùng năm</h2>
                        <div class="vung-bieu-do">
                            <canvas id="bieuDoNhietVung"></canvas>
                        </div>
                    </div>
                    <div class="KHUNG-CON-TRONG-TAB" style="position: relative; min-height: 250px;">
                        <h2 class="tieu-de-bieu-do" id="tieuDeNhietDT">Doanh thu giao hàng theo vùng năm</h2>
                        <div class="vung-bieu-do">
                            <canvas id="bieuDoNhietVungDT"></canvas>
                        </div>
                    </div>
                </div>
                <div id="khuVucBieuDoKhachHang" style="display: none; position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.5); z-index: 9999; justify-content: center; align-items: flex-start; padding: 40px 20px;">
                    <div style="background: #fff; width: 90%; max-width: 2600px; max-height: 90vh; border-radius: 8px; padding: 25px; position: relative; box-shadow: 0 10px 25px rgba(0,0,0,0.1); overflow-y: auto;">
                        <button onclick="document.getElementById('khuVucBieuDoKhachHang').style.display = 'none'" style="position: absolute; top: 15px; right: 15px; background: none; border: none; font-size: 24px; cursor: pointer; color: #64748b;">&times;</button>
                        <h3 id="tieuDeBieuDoKhachHang" style="text-align: center; color: #1e293b; margin-bottom: 20px; font-weight: bold;">Chi tiết Sản lượng (kg) & Doanh thu (tr.đ) theo Khách hàng</h3>
                        <div style="width: 100%; overflow-x: auto;">
                            <canvas id="bieuDoNhietKhachHang" style="width: 100%;"></canvas>
                        </div>
                    </div>
                </div>
            </div>
            <!-- TAB CON 2: BÁO CÁO CHI PHÍ VẬN CHUYỂN -->
            <div id="panelBaoCaoVC" class="KHUNG-CON-TRONG-TAB" style="display: none;">
                <div class="bc-toolbar">
                    <div class="bc-title-box">
                        <span>🚚 BÁO CÁO TỔNG HỢP CHI PHÍ VẬN CHUYỂN</span>
                    </div>
                    <div class="bc-filters">
                        <select id="bcVcNam" class="bc-select" title="Chọn năm"></select>
                        <select id="bcVcThang" class="bc-select" title="Chọn tháng">
                            <option value="ALL">Tất cả 12 tháng</option>
                            <option value="1">Tháng 01</option>
                            <option value="2">Tháng 02</option>
                            <option value="3">Tháng 03</option>
                            <option value="4">Tháng 04</option>
                            <option value="5">Tháng 05</option>
                            <option value="6">Tháng 06</option>
                            <option value="7">Tháng 07</option>
                            <option value="8">Tháng 08</option>
                            <option value="9">Tháng 09</option>
                            <option value="10">Tháng 10</option>
                            <option value="11">Tháng 11</option>
                            <option value="12">Tháng 12</option>
                        </select>
                        <select id="bcVcXe" class="bc-select" title="Chọn phương tiện">
                            <option value="ALL">Tất cả xe</option>
                        </select>
                        <select id="bcVcNganh" class="bc-select" title="Chọn ngành">
                            <option value="All">Tất cả ngành</option>
                            <option value="Sơn">Ngành Sơn</option>
                            <option value="TBVS">Ngành TBVS</option>
                        </select>
                        <button type="button" id="btnTaiBaoCaoVC" class="bc-btn-primary" title="Tải lại dữ liệu">
                            <i class="fa-solid fa-rotate"></i> Tải
                        </button>
                    </div>
                </div>
                <div id="loadingBaoCaoVC" class="bc-loading" style="display: none;">
                    <i class="fa-solid fa-spinner fa-spin"></i> Đang tổng hợp dữ liệu chi phí vận chuyển...
                </div>
                <!-- 4 Thẻ KPI -->
                <div class="bc-kpi-grid">
                    <div class="bc-kpi-card">
                        <div class="bc-kpi-label">TỔNG CHI PHÍ VẬN CHUYỂN</div>
                        <div class="bc-kpi-val" id="bcVcKpiTong">0 đ</div>
                        <div class="bc-kpi-sub" id="bcVcKpiTongSub">--</div>
                    </div>
                    <div class="bc-kpi-card bc-kpi-amber">
                        <div class="bc-kpi-label">BIẾN PHÍ (Dầu, ePass, Bến, Lương chuyến)</div>
                        <div class="bc-kpi-val" id="bcVcKpiBienPhi">0 đ</div>
                        <div class="bc-kpi-sub" id="bcVcKpiBienPhiSub">0% tổng chi phí</div>
                    </div>
                    <div class="bc-kpi-card bc-kpi-cyan">
                        <div class="bc-kpi-label">ĐỊNH PHÍ & SỬA CHỮA XE</div>
                        <div class="bc-kpi-val" id="bcVcKpiDinhPhi">0 đ</div>
                        <div class="bc-kpi-sub" id="bcVcKpiDinhPhiSub">0% tổng chi phí</div>
                    </div>
                    <div class="bc-kpi-card bc-kpi-rose">
                        <div class="bc-kpi-label">CHI PHÍ / KM & TỶ LỆ DOANH THU</div>
                        <div class="bc-kpi-val" id="bcVcKpiDonGia">0 đ/km</div>
                        <div class="bc-kpi-sub" id="bcVcKpiTyLeDT">Chiếm 0.0% doanh thu VC</div>
                    </div>
                </div>
                <!-- 3 Biểu đồ: Cột 45% | Tròn 20% | Thanh 35% -->
                <div class="vung-bieu-do-ba-ngang">
                    <div class="KHUNG-CON-TRONG-TAB bieu-do-cot-45" style="min-height: 290px;">
                        <h3 class="tieu-de-bieu-do">Diễn biến Chi phí Vận chuyển qua 12 tháng</h3>
                        <div style="height: 250px; position: relative;">
                            <canvas id="chartBcVcTrend"></canvas>
                        </div>
                    </div>
                    <div class="KHUNG-CON-TRONG-TAB bieu-do-tron-20" style="min-height: 290px;">
                        <h3 class="tieu-de-bieu-do" id="titleChartBcVcPie">Cơ cấu Chi phí Vận chuyển</h3>
                        <div style="height: 250px; position: relative;">
                            <canvas id="chartBcVcPie"></canvas>
                        </div>
                    </div>
                    <div class="KHUNG-CON-TRONG-TAB bieu-do-thanh-35" style="min-height: 290px;">
                        <h3 class="tieu-de-bieu-do" id="titleChartBcVcBar4">Cơ cấu Chi phí theo 4 nhóm</h3>
                        <div style="height: 250px; position: relative;">
                            <canvas id="chartBcVcBar4"></canvas>
                        </div>
                    </div>
                </div>
                <!-- Bảng ma trận chi tiết qua 12 tháng -->
                <div class="bc-table-wrap">
                    <table class="bc-matrix-table" id="tableBcVcMatrix">
                        <thead>
                            <tr>
                                <th>Hạng mục chi phí Vận chuyển</th>
                                <th>T1</th><th>T2</th><th>T3</th><th>T4</th><th>T5</th><th>T6</th>
                                <th>T7</th><th>T8</th><th>T9</th><th>T10</th><th>T11</th><th>T12</th>
                                <th>Tổng năm</th>
                                <th>Tỷ trọng</th>
                            </tr>
                        </thead>
                        <tbody id="tbodyBcVcMatrix"></tbody>
                    </table>
                </div>
            </div>
            <!-- TAB CON 3: BÁO CÁO CHI PHÍ KHO -->
            <div id="panelBaoCaoKho" class="KHUNG-CON-TRONG-TAB" style="display: none;">
                <div class="bc-toolbar">
                    <div class="bc-title-box">
                        <span>🏭 BÁO CÁO TỔNG HỢP CHI PHÍ KHO</span>
                    </div>
                    <div class="bc-filters">
                        <select id="bcKhoNam" class="bc-select" title="Chọn năm"></select>
                        <select id="bcKhoThang" class="bc-select" title="Chọn tháng">
                            <option value="ALL">Tất cả 12 tháng</option>
                            <option value="1">Tháng 01</option>
                            <option value="2">Tháng 02</option>
                            <option value="3">Tháng 03</option>
                            <option value="4">Tháng 04</option>
                            <option value="5">Tháng 05</option>
                            <option value="6">Tháng 06</option>
                            <option value="7">Tháng 07</option>
                            <option value="8">Tháng 08</option>
                            <option value="9">Tháng 09</option>
                            <option value="10">Tháng 10</option>
                            <option value="11">Tháng 11</option>
                            <option value="12">Tháng 12</option>
                        </select>
                        <select id="bcKhoNganh" class="bc-select" title="Phân bổ theo ngành">
                            <option value="All">Tổng (Sơn + TBVS)</option>
                            <option value="Sơn">Ngành Sơn</option>
                            <option value="TBVS">Ngành TBVS</option>
                        </select>
                        <button type="button" id="btnTaiBaoCaoKho" class="bc-btn-primary" title="Tải lại dữ liệu">
                            <i class="fa-solid fa-rotate"></i> Tải
                        </button>
                    </div>
                </div>
                <div id="loadingBaoCaoKho" class="bc-loading" style="display: none;">
                    <i class="fa-solid fa-spinner fa-spin"></i> Đang tổng hợp dữ liệu chi phí kho...
                </div>
                <!-- 4 Thẻ KPI Kho -->
                <div class="bc-kpi-grid">
                    <div class="bc-kpi-card">
                        <div class="bc-kpi-label">TỔNG CHI PHÍ KHO</div>
                        <div class="bc-kpi-val" id="bcKhoKpiTong">0 đ</div>
                        <div class="bc-kpi-sub" id="bcKhoKpiTongSub">--</div>
                    </div>
                    <div class="bc-kpi-card bc-kpi-amber">
                        <div class="bc-kpi-label">Tổng Biến phí</div>
                        <div class="bc-kpi-val" id="bcKhoKpiNhanSu">0 đ</div>
                        <div class="bc-kpi-sub" id="bcKhoKpiNhanSuSub">0% tổng chi phí</div>
                    </div>
                    <div class="bc-kpi-card bc-kpi-cyan">
                        <div class="bc-kpi-label">Tổng Định phí</div>
                        <div class="bc-kpi-val" id="bcKhoKpiVanHanh">0 đ</div>
                        <div class="bc-kpi-sub" id="bcKhoKpiVanHanhSub">0% tổng chi phí</div>
                    </div>
                    <div class="bc-kpi-card bc-kpi-emerald">
                        <div class="bc-kpi-label">Tỷ lệ CP Kho / Doanh thu</div>
                        <div class="bc-kpi-val" id="bcKhoKpiDonGia">0.0%</div>
                        <div class="bc-kpi-sub" id="bcKhoKpiSanLuong">Chiếm 0.0% doanh thu (0 đ)</div>
                    </div>
                </div>
                <!-- 3 Biểu đồ Kho: Cột 45% | Tròn 20% | Khung 4 nhóm 35% -->
                <div class="vung-bieu-do-ba-ngang">
                    <div class="KHUNG-CON-TRONG-TAB bieu-do-cot-45" style="min-height: 290px;">
                        <h3 class="tieu-de-bieu-do">Diễn biến Chi phí Kho qua 12 tháng</h3>
                        <div style="height: 250px; position: relative;">
                            <canvas id="chartBcKhoTrend"></canvas>
                        </div>
                    </div>
                    <div class="KHUNG-CON-TRONG-TAB bieu-do-tron-20" style="min-height: 290px;">
                        <h3 class="tieu-de-bieu-do" id="titleChartBcKhoPie">Cơ cấu 3 nhóm (Cả năm)</h3>
                        <div style="height: 250px; position: relative;">
                            <canvas id="chartBcKhoPie"></canvas>
                        </div>
                    </div>
                    <div class="KHUNG-CON-TRONG-TAB bieu-do-thanh-35" style="min-height: 290px;">
                        <h3 class="tieu-de-bieu-do" id="titleChartBcKhoBar4">Cơ cấu 4 nhóm &amp; Tỷ trọng ngành (Cả năm)</h3>
                        <div style="height: 250px; position: relative;">
                            <canvas id="chartBcKhoBar4"></canvas>
                        </div>
                    </div>
                </div>
                <!-- Bảng ma trận chi tiết Kho qua 12 tháng -->
                <div class="bc-table-wrap">
                    <table class="bc-matrix-table" id="tableBcKhoMatrix">
                        <thead>
                            <tr>
                                <th>Hạng mục chi phí Kho</th>
                                <th>T1</th><th>T2</th><th>T3</th><th>T4</th><th>T5</th><th>T6</th>
                                <th>T7</th><th>T8</th><th>T9</th><th>T10</th><th>T11</th><th>T12</th>
                                <th>Tổng năm</th>
                                <th>Tỷ trọng</th>
                            </tr>
                        </thead>
                        <tbody id="tbodyBcKhoMatrix"></tbody>
                    </table>
                </div>
            </div>
        </div>
        <!--THÊM MỚI (4 TAB CON: CHI PHÍ, NHIÊN LIỆU, ePASS & BẾN)-->
        <div id="them-moi" class="trang-content">
            <button id="NUT-LAM-MOI-APP" class="nut-reset-treo" title="Tải lại ứng dụng"><svg viewBox="0 0 24 24"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l.67-.19"/></svg></button>
            <!-- THANH TAB KIỂU MENU TRÊN -->
            <div class="thanh-tab-menu-tren co-nut-reset">
                <button id="tabBtnChiPhi" type="button" class="nut-tab-tren active" onclick="chuyenTabNhapLieu('chi-phi')">
                    CHI PHÍ
                </button>
                <button id="tabBtnNhienLieu" type="button" class="nut-tab-tren" onclick="chuyenTabNhapLieu('nhien-lieu')">
                    NHIÊN LIỆU
                </button>
                <button id="tabBtnEpass" type="button" class="nut-tab-tren" onclick="chuyenTabNhapLieu('epass')">
                    ePASS
                </button>
                <button id="tabBtnBcp" type="button" class="nut-tab-tren" onclick="chuyenTabNhapLieu('bcp')">
                    BẾN
                </button>
            </div>
            <!-- TAB 1: NHẬP NGHIỆP VỤ PHÁT SINH KHO (COLLECTION CHIPHI) -->
            <div id="panelNhapChiPhi" class="KHUNG-CON-TRONG-TAB">
                <h3 style="font-size: 16px; color: #0082C8; font-weight: 700; border-bottom: 2px solid #e2e8f0; padding-bottom: 10px; margin-bottom: 15px;">
                    📝 NHẬP NGHIỆP VỤ PHÁT SINH KHO
                </h3>
                <div style="display: flex; flex-direction: column; gap: 12px;">
                    <div style="display: flex; flex-direction: column; gap: 4px;">
                        <label style="font-size: 12px; font-weight: 700; color: #475569;">Ngày chứng từ / phát sinh:</label>
                        <input type="date" id="nvNgay" style="padding: 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px; font-weight: bold; color: #334155;">
                    </div>
                    <div style="display: flex; flex-direction: column; gap: 4px;">
                        <label style="font-size: 12px; font-weight: 700; color: #475569;">Hạng mục chi phí:</label>
                        <select id="nvHangMuc" class="Dropdown" onchange="tuDongChonTyLeTheoHangMuc(this.value); tinhPhanBoNghiepVu('thay-doi-nguyen-tac')">
                            <option value="">-- Chọn hạng mục --</option>
                            <optgroup label="PHÍ KHO">
                                <option value="Thuê mặt bằng">Thuê mặt bằng</option>
                                <option value="Phân bổ phí sửa kho">Phân bổ phí sửa kho</option>
                                <option value="Phân bổ phí PCCC">Phân bổ phí PCCC</option>
                                <option value="Phân bổ phí PCCC (bảo trì)">Phân bổ phí PCCC (bảo trì)</option>
                                <option value="Bảo hiểm cháy nổ">Bảo hiểm cháy nổ</option>
                                <option value="Lương vị trí, phụ cấp QL, TK, BV">Lương vị trí, phụ cấp QL, TK, BV</option>
                                <option value="Trích BH, CĐ: QL, TK, BV">Trích BH, CĐ: QL, TK, BV</option>
                                <option value="Tiện ích kho">Tiện ích kho</option>
                                <option value="Bảo trì kho">Bảo trì kho</option>
                                <option value="Lương sản lượng thủ kho">Lương sản lượng thủ kho</option>
                                <option value="Lương sản lượng bốc xếp">Lương sản lượng bốc xếp</option>
                                <option value="Lương ngoài giờ">Lương ngoài giờ</option>
                            </optgroup>
                            <optgroup label="PHÍ LOGISTICS">
                                <option value="Thuê xe">Thuê xe</option>
                                <option value="Đăng kiểm">Đăng kiểm</option>
                                <option value="Bảo hiểm xe">Bảo hiểm xe</option>
                                <option value="Giám sát hành trình">Giám sát hành trình</option>
                                <option value="Lương vị trí, phụ cấp TX">Lương vị trí, phụ cấp TX</option>
                                <option value="Lương vị trí, phụ cấp GN, BX">Lương vị trí, phụ cấp GN, BX</option>
                                <option value="Trích BH, CĐ: TX">Trích BH, CĐ: TX</option>
                                <option value="Trích BH, CĐ: GN, BX">Trích BH, CĐ: GN, BX</option>
                                <option value="Nhiên liệu">Nhiên liệu</option>
                                <option value="BOT">BOT</option>
                                <option value="Bảo trì, bảo dưỡng xe">Bảo trì, bảo dưỡng xe</option>
                                <option value="Chi phí giao hàng">Chi phí giao hàng</option>
                                <option value="Lương km tài xế">Lương km tài xế</option>
                                <option value="Lương sản lượng Tài xế">Lương sản lượng Tài xế</option>
                                <option value="Lương sản lượng giao nhận">Lương sản lượng giao nhận</option>
                            </optgroup>
                        </select>
                    </div>
                    <div style="display: flex; gap: 12px; width: 100%;">
                        <div id="vungTongTien" style="flex: 6; min-width: 0; display: flex; flex-direction: column; gap: 4px;">
                            <label style="font-size: 12px; font-weight: 700; color: #475569;">Tổng số tiền thực tế (VNĐ):</label>
                            <input type="number" id="nvTongTien" oninput="tinhPhanBoNghiepVu()" placeholder="Nhập số tiền..." style="padding: 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 15px; font-weight: 700; color: #1e293b; text-align: right; width: 100%; min-width: 0; box-sizing: border-box;">
                        </div>
                        <div id="vungPhuongTien" style="display: none; flex: 4; min-width: 0; flex-direction: column; gap: 4px;">
                            <label style="font-size: 12px; font-weight: 700; color: #475569;">Phương tiện:</label>
                            <select id="nvPhuongTien" style="padding: 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px; background: #fff; font-weight: bold; color: #1e293b; width: 100%; min-width: 0; box-sizing: border-box; height: 41px;">
                                <option value="">-- Chọn xe --</option>
                                <option value="65C-06126">65C-06126</option>
                                <option value="65H-02591">65H-02591</option>
                                <option value="65C-12290">65C-12290</option>
                            </select>
                        </div>
                    </div>
                    <div style="display: flex; flex-direction: column; gap: 4px;">
                        <label style="font-size: 12px; font-weight: 700; color: #475569;">Nguyên tắc phân bổ:</label>
                        <select id="nvKieuPhanBo" onchange="tinhPhanBoNghiepVu('thay-doi-nguyen-tac')" style="padding: 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px; background: #fff; font-weight: bold; color: #0082C8;">
                            <option value="Sơn: 50 - TBVS: 50">Kho 50% / 50%</option>
                            <option value="Sơn: 67 - TBVS: 33">Vận tải 67% / 33%</option>
                            <option value="Sơn: 35 - TBVS: 65">Thuê kho 35% / 65%</option>
                            <option value="tbvs-truoc">Phân bổ TBVS trước</option>
                        </select>
                    </div>
                    <div id="vungNhapTBVS" style="display: none; flex-direction: column; gap: 4px;">
                        <label style="font-size: 12px; font-weight: 700; color: #1e293b;">Số tiền TBVS tự phân bổ (VNĐ):</label>
                        <input type="number" id="tienTBVSInput" oninput="tinhPhanBoNghiepVu('nhap-tay')" placeholder="Nhập số tiền cho TBVS..." style="padding: 10px; border: 1px solid #22c55e; border-radius: 8px; font-size: 14px; font-weight: 700; color: #22c55e; text-align: right; background: #f0fdf4;">
                    </div>
                    <div style="display: flex; gap: 10px; margin-top: 5px; background: #f8fafc; padding: 10px; border-radius: 8px; border: 1px dashed #cbd5e1;">
                        <div style="flex:1; text-align: center; font-size: 12px; color: #475569;">Sơn phân bổ:<br><strong id="previewSon" style="color:#ef4444; font-size: 14px;">0 đ</strong></div>
                        <div style="flex:1; text-align: center; font-size: 12px; color: #475569;">TBVS phân bổ:<br><strong id="previewTBVS" style="color:#22c55e; font-size: 14px;">0 đ</strong></div>
                    </div>
                    <div style="display: flex; flex-direction: column; gap: 4px;">
                        <label style="font-size: 12px; font-weight: 700; color: #475569;">Ghi chú nội dung nghiệp vụ:</label>
                        <input type="text" id="nvGhiChu" placeholder="Ví dụ: Thanh toán tiền điện kho tháng 07..." style="padding: 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px;">
                    </div>
                    <button id="btnLuuNghiepVu" class="nut-gui-xac-nhan" onclick="luuNghiepVuVaoFirebase()" style="width: 100%; background: #0082C8; color: #fff; border: none; padding: 12px; border-radius: 30px; font-size: 15px; font-weight: 700; cursor: pointer; margin-top: 10px; display: flex; align-items: center; justify-content: center; gap: 8px; box-shadow: 0 4px 12px rgba(0, 130, 200, 0.25);">
                        <i class="fa-solid fa-cloud-arrow-up"></i> Ghi Sổ
                    </button>
                </div>
            </div>
            <!-- TAB 2: NHẬP LẦN ĐỔ NHIÊN LIỆU PHƯƠNG TIỆN (COLLECTION NHIENLIEU) -->
            <div id="panelNhapNhienLieu" class="KHUNG-CON-TRONG-TAB" style="display: none;">
                <h3 style="font-size: 16px; color: #16a34a; font-weight: 700; border-bottom: 2px solid #e2e8f0; padding-bottom: 10px; margin-bottom: 15px;">
                    ⛽ NHẬP LẦN ĐỔ NHIÊN LIỆU XE
                </h3>
                <div style="display: flex; flex-direction: column; gap: 12px;">
                    <div style="display: flex; flex-direction: column; gap: 4px;">
                        <label style="font-size: 12px; font-weight: 700; color: #475569;">Ngày đổ nhiên liệu:</label>
                        <input type="date" id="nlNgayDo" style="padding: 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px; font-weight: bold; color: #334155;">
                    </div>
                    <div style="display: flex; flex-direction: column; gap: 4px;">
                        <label style="font-size: 12px; font-weight: 700; color: #475569;">Phương tiện:</label>
                        <select id="nlBienSo" style="padding: 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px; background: #fff; font-weight: bold; color: #1e293b; width: 100%; box-sizing: border-box;">
                            <option value="">-- Chọn xe --</option>
                            <option value="65C-06126">65C-06126</option>
                            <option value="65H-02591">65H-02591</option>
                            <option value="65C-12290">65C-12290</option>
                        </select>
                    </div>
                    <div style="display: flex; gap: 10px; width: 100%;">
                        <div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px;">
                            <label style="font-size: 12px; font-weight: 700; color: #475569;">Số lít đổ (Lít):</label>
                            <input type="text" inputmode="decimal" id="nlSoLit" oninput="tinhThanhTienNhienLieu()" placeholder="0.00" style="padding: 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px; font-weight: 700; color: #0284c7; text-align: right; width: 100%; min-width: 0; box-sizing: border-box;">
                        </div>
                        <div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px;">
                            <label style="font-size: 12px; font-weight: 700; color: #475569;">Đơn giá (VNĐ/lít):</label>
                            <input type="text" inputmode="numeric" id="nlDonGia" oninput="tinhThanhTienNhienLieu()" placeholder="0" style="padding: 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px; font-weight: 700; color: #334155; text-align: right; width: 100%; min-width: 0; box-sizing: border-box;">
                            <small id="goiYDonGiaNl" style="font-size: 11px; color: #64748b; min-height: 15px;"></small>
                        </div>
                    </div>
                    <div style="display: flex; flex-direction: column; gap: 4px;">
                        <label style="font-size: 12px; font-weight: 700; color: #475569;">Thành tiền (VNĐ):</label>
                        <input type="text" id="nlSoTien" data-raw="0" readonly placeholder="0 đ" style="padding: 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 15px; font-weight: 700; color: #16a34a; text-align: right; background: #f0fdf4; width: 100%; box-sizing: border-box; cursor: default;">
                    </div>
                    <div style="display: flex; flex-direction: column; gap: 4px;">
                        <label style="font-size: 12px; font-weight: 700; color: #475569;">Ghi chú / Số chứng từ:</label>
                        <input type="text" id="nlGhiChu" placeholder="Ví dụ: Đổ dầu tại cây xăng / phiếu xuất..." style="padding: 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px;">
                    </div>
                    <button id="btnLuuNhienLieu" type="button" onclick="luuNhienLieuVaoFirebase()" style="width: 100%; background: #16a34a; color: #fff; border: none; padding: 12px; border-radius: 30px; font-size: 15px; font-weight: 700; cursor: pointer; margin-top: 6px; display: flex; align-items: center; justify-content: center; gap: 8px; box-shadow: 0 4px 12px rgba(22, 163, 74, 0.25);">
                        <i class="fa-solid fa-gas-pump"></i> Lưu lần đổ nhiên liệu
                    </button>
                </div>
            </div>
            <!-- TAB 3: NHẬP PHÍ ePASS PHƯƠNG TIỆN (COLLECTION EPASS) -->
            <div id="panelNhapEpass" class="KHUNG-CON-TRONG-TAB" style="display: none;">
                <h3 style="font-size: 16px; color: #0284c7; font-weight: 700; border-bottom: 2px solid #e2e8f0; padding-bottom: 10px; margin-bottom: 15px;">
                    💳 NHẬP PHÍ ePASS XE
                </h3>
                <div style="display: flex; flex-direction: column; gap: 12px;">
                    <div style="display: flex; flex-direction: column; gap: 4px;">
                        <label style="font-size: 12px; font-weight: 700; color: #475569;">Ngày:</label>
                        <input type="date" id="epNgay" onchange="taiDanhSachChuyenEpass()" style="padding: 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px; font-weight: bold; color: #334155;">
                    </div>
                    <div style="display: flex; flex-direction: column; gap: 4px;">
                        <label style="font-size: 12px; font-weight: 700; color: #475569;">Phương tiện:</label>
                        <select id="epBienSo" onchange="taiDanhSachChuyenEpass(); goiYTienEpassGanNhat()" style="padding: 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px; background: #fff; font-weight: bold; color: #1e293b; width: 100%; box-sizing: border-box;">
                            <option value="">-- Chọn xe --</option>
                            <option value="65C-06126">65C-06126</option>
                            <option value="65H-02591">65H-02591</option>
                            <option value="65C-12290">65C-12290</option>
                        </select>
                    </div>
                    <div style="display: flex; flex-direction: column; gap: 4px;">
                        <label style="font-size: 12px; font-weight: 700; color: #475569;">Chuyến (để tính chi phí chuyến):</label>
                        <select id="epChuyen" style="padding: 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px; background: #fff; font-weight: 600; color: #1e293b; width: 100%; box-sizing: border-box;">
                            <option value="">-- Chọn chuyến --</option>
                        </select>
                    </div>
                    <div style="display: flex; flex-direction: column; gap: 4px;">
                        <label style="font-size: 12px; font-weight: 700; color: #475569;">Trạm:</label>
                        <select id="epTramThuPhi" onchange="xuLyChonTramEpass(); goiYTienEpassGanNhat()" style="padding: 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px; background: #fff; font-weight: 600; color: #1e293b; width: 100%; box-sizing: border-box;">
                            <option value="">-- Chọn trạm thu phí --</option>
                            <option value="__THEM_MOI__">+ Thêm trạm mới...</option>
                        </select>
                        <input type="text" id="epTramMoi" oninput="goiYTienEpassGanNhat()" placeholder="Nhập tên trạm thu phí mới..." style="display: none; margin-top: 6px; padding: 10px; border: 1px solid #0284c7; border-radius: 8px; font-size: 13px; background: #f0f9ff; width: 100%; box-sizing: border-box;">
                    </div>
                    <div style="display: flex; flex-direction: column; gap: 4px;">
                        <label style="font-size: 12px; font-weight: 700; color: #475569;">Số tiền ePass:</label>
                        <input type="text" inputmode="decimal" id="epSoTien" oninput="dinhDangSoTienEpass()" placeholder="0.00" style="padding: 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 15px; font-weight: 700; color: #0284c7; text-align: right; width: 100%; box-sizing: border-box;">
                        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; min-height: 16px;">
                            <small id="goiYTienEpass" style="font-size: 11px; color: #64748b;"></small>
                            <small id="previewTienEpass" style="font-size: 12px; font-weight: 700; color: #16a34a; text-align: right;">0 đ</small>
                        </div>
                    </div>
                    <button id="btnLuuEpass" type="button" onclick="luuEpassVaoFirebase()" style="width: 100%; background: #0284c7; color: #fff; border: none; padding: 12px; border-radius: 30px; font-size: 15px; font-weight: 700; cursor: pointer; margin-top: 6px; display: flex; align-items: center; justify-content: center; gap: 8px; box-shadow: 0 4px 12px rgba(2, 132, 199, 0.25);">
                        <i class="fa-solid fa-credit-card"></i> Lưu phí ePass
                    </button>
                </div>
            </div>
            <!-- TAB 4: NHẬP PHÍ BẾN - CẦU - PHÀ PHƯƠNG TIỆN (COLLECTION BENCAUPHA) -->
            <div id="panelNhapBcp" class="KHUNG-CON-TRONG-TAB" style="display: none;">
                <h3 style="font-size: 16px; color: #0f766e; font-weight: 700; border-bottom: 2px solid #e2e8f0; padding-bottom: 10px; margin-bottom: 15px;">
                    🚢 NHẬP PHÍ BẾN - CẦU - PHÀ XE
                </h3>
                <div style="display: flex; flex-direction: column; gap: 12px;">
                    <div style="display: flex; flex-direction: column; gap: 4px;">
                        <label style="font-size: 12px; font-weight: 700; color: #475569;">Ngày:</label>
                        <input type="date" id="bcpNgay" onchange="taiDanhSachChuyenBcp()" style="padding: 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px; font-weight: bold; color: #334155;">
                    </div>
                    <div style="display: flex; flex-direction: column; gap: 4px;">
                        <label style="font-size: 12px; font-weight: 700; color: #475569;">Phương tiện:</label>
                        <select id="bcpBienSo" onchange="taiDanhSachChuyenBcp(); goiYTienBcpGanNhat()" style="padding: 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px; background: #fff; font-weight: bold; color: #1e293b; width: 100%; box-sizing: border-box;">
                            <option value="">-- Chọn xe --</option>
                            <option value="65C-06126">65C-06126</option>
                            <option value="65H-02591">65H-02591</option>
                            <option value="65C-12290">65C-12290</option>
                        </select>
                    </div>
                    <div style="display: flex; flex-direction: column; gap: 4px;">
                        <label style="font-size: 12px; font-weight: 700; color: #475569;">Chuyến (để tính chi phí chuyến):</label>
                        <select id="bcpChuyen" style="padding: 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px; background: #fff; font-weight: 600; color: #1e293b; width: 100%; box-sizing: border-box;">
                            <option value="">-- Chọn chuyến --</option>
                        </select>
                    </div>
                    <div style="display: flex; flex-direction: column; gap: 4px;">
                        <label style="font-size: 12px; font-weight: 700; color: #475569;">Bến / Cầu / Phà:</label>
                        <select id="bcpDiaDiem" onchange="xuLyChonDiaDiemBcp(); goiYTienBcpGanNhat()" style="padding: 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px; background: #fff; font-weight: 600; color: #1e293b; width: 100%; box-sizing: border-box;">
                            <option value="">-- Chọn bến / cầu / phà --</option>
                            <option value="__THEM_MOI__">+ Thêm mới...</option>
                        </select>
                        <input type="text" id="bcpDiaDiemMoi" oninput="goiYTienBcpGanNhat()" placeholder="Nhập tên bến / cầu / phà mới..." style="display: none; margin-top: 6px; padding: 10px; border: 1px solid #0f766e; border-radius: 8px; font-size: 13px; background: #f0fdfa; width: 100%; box-sizing: border-box;">
                    </div>
                    <div style="display: flex; flex-direction: column; gap: 4px;">
                        <label style="font-size: 12px; font-weight: 700; color: #475569;">Số tiền Bến - Cầu - Phà:</label>
                        <input type="text" inputmode="decimal" id="bcpSoTien" oninput="dinhDangSoTienBcp()" placeholder="0.00" style="padding: 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 15px; font-weight: 700; color: #0f766e; text-align: right; width: 100%; box-sizing: border-box;">
                        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; min-height: 16px;">
                            <small id="goiYTienBcp" style="font-size: 11px; color: #64748b;"></small>
                            <small id="previewTienBcp" style="font-size: 12px; font-weight: 700; color: #16a34a; text-align: right;">0 đ</small>
                        </div>
                    </div>
                    <button id="btnLuuBcp" type="button" onclick="luuBcpVaoFirebase()" style="width: 100%; background: #0f766e; color: #fff; border: none; padding: 12px; border-radius: 30px; font-size: 15px; font-weight: 700; cursor: pointer; margin-top: 6px; display: flex; align-items: center; justify-content: center; gap: 8px; box-shadow: 0 4px 12px rgba(15, 118, 110, 0.25);">
                        <i class="fa-solid fa-ferry"></i> Lưu phí Bến - Cầu - Phà
                    </button>
                </div>
            </div>
        </div>
        <!--VẬN CHUYỂN (6 TAB CON RIÊNG: VẬN CHUYỂN | NHIÊN LIỆU | ePASS | BẾN | PHÍ TỈNH | PHÂN BỔ)-->
        <div id="van-chuyen" class="trang-content">
            <!-- THANH TAB KIỂU MENU TRÊN -->
            <div class="thanh-tab-menu-tren">
                <button id="tabBtnVanChuyen" type="button" class="nut-tab-tren active" onclick="chuyenTabVanChuyen('van-chuyen')">
                    VẬN CHUYỂN
                </button>
                <button id="tabBtnXemNhienLieu" type="button" class="nut-tab-tren" onclick="chuyenTabVanChuyen('xem-nhien-lieu')">
                    NHIÊN LIỆU
                </button>
                <button id="tabBtnXemEpass" type="button" class="nut-tab-tren" onclick="chuyenTabVanChuyen('xem-epass')">
                    ePASS
                </button>
                <button id="tabBtnXemBcp" type="button" class="nut-tab-tren" onclick="chuyenTabVanChuyen('xem-bcp')">
                    BẾN
                </button>
                <button id="tabBtnXemPhiTinh" type="button" class="nut-tab-tren" onclick="chuyenTabVanChuyen('xem-phi-tinh')">
                    PHÍ TỈNH
                </button>
                <button id="tabBtnPhanBo" type="button" class="nut-tab-tren" onclick="chuyenTabVanChuyen('phan-bo')">
                    PHÂN BỔ
                </button>
            </div>
            <!-- TAB CON 1: LỊCH SỬ VẬN CHUYỂN -->
            <div id="panelVanChuyen" class="KHUNG-CON-TRONG-TAB khung-van-chuyen-chinh">
                <!-- PHẦN CỐ ĐỊNH Ở TRÊN (STICKY HEADER) -->
                <div class="sticky-header-vc">
                    <h3 style="font-size: 15px; color: #0082C8; font-weight: 700; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px; margin-bottom: 10px; display: flex; align-items: center; justify-content: space-between; margin-top: 0;">
                        <span>🚚 LỊCH SỬ VẬN CHUYỂN</span>
                    </h3>
                    <!-- THANH CÔNG CỤ: CHỌN THÁNG, PHƯƠNG TIỆN, NÚT TẢI CÙNG 1 HÀNG -->
                    <div class="thanh-cong-cu-van-chuyen">
                        <!-- 1. Ô chọn tháng -->
                        <div class="hop-chon-thang-vc">
                            <span style="font-size: 12px;">📅</span>
                            <span id="labelThangNamVC" style="font-weight: 600; font-size: 11px; color: #1e293b; white-space: nowrap;">11/2026</span>
                            <input type="month" id="thangVanChuyen" onchange="dongBoThangVanChuyen(this.value)" class="input-an-thang-vc" />
                        </div>
                        <!-- 2. Dropdown lọc phương tiện -->
                        <select id="filterPhuongTien" onchange="dongBoXeVanChuyen(this.value)" class="select-phuong-tien-vc">
                            <option value="">-- Tất cả xe --</option>
                            <option value="65C-06126">65C-06126</option>
                            <option value="65C-12290">65C-12290</option>
                            <option value="65H-02591">65H-02591</option>
                            <option value="Xe máy">Xe máy</option>
                        </select>
                        <!-- 3. Nút Tải dữ liệu -->
                        <button id="btnTaiLichSuVC" class="btn-tai-du-lieu-vc">
                            <i class="fa-solid fa-cloud-arrow-down"></i> Tải dữ liệu
                        </button>
                    </div>
                </div>
                <!-- PHẦN DANH SÁCH CUỘN ĐỘC LẬP BÊN DƯỚI -->
                <div id="danhSachLichSuVanChuyen" class="danh-sach-cuon-vc">
                    <!-- Dữ liệu sẽ tự động render ra đây -->
                </div>
            </div>
            <!-- TAB CON 2: XEM LẠI NHIÊN LIỆU RIÊNG -->
            <div id="panelXemNhienLieu" class="KHUNG-CON-TRONG-TAB" style="display: none;">
                <h3 style="font-size: 15px; color: #16a34a; font-weight: 700; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px; margin-bottom: 10px; display: flex; align-items: center; justify-content: space-between; margin-top: 0;">
                    <span>⛽ LỊCH SỬ NHIÊN LIỆU</span>
                    <span id="tongTienXemNhienLieu" style="font-size: 12px; font-weight: 700; color: #16a34a;">0 đ</span>
                </h3>
                <div style="display: flex; gap: 6px; margin-bottom: 10px; flex-wrap: wrap; align-items: center;">
                    <div class="hop-chon-thang-vc">
                        <span style="font-size: 12px;">📅</span>
                        <span id="labelThangXemNhienLieu" style="font-weight: 600; font-size: 11px; color: #1e293b; white-space: nowrap;">11/2026</span>
                        <input type="month" id="thangXemNhienLieu" onchange="dongBoThangVanChuyen(this.value)" class="input-an-thang-vc" />
                    </div>
                    <select id="filterXeXemNhienLieu" onchange="dongBoXeVanChuyen(this.value)" style="flex: 1; min-width: 120px; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 12px; font-weight: 600; background: #fff; color: #1e293b;">
                        <option value="">-- Tất cả xe --</option>
                        <option value="65C-06126">65C-06126</option>
                        <option value="65C-12290">65C-12290</option>
                        <option value="65H-02591">65H-02591</option>
                    </select>
                    <button type="button" onclick="xemLaiDanhSachNhienLieu()" style="padding: 8px 12px; border: none; border-radius: 8px; background: #16a34a; color: #fff; font-size: 12px; font-weight: 700; cursor: pointer; white-space: nowrap;">
                        <i class="fa-solid fa-rotate"></i> Tải
                    </button>
                </div>
                <div id="danhSachXemNhienLieu" style="display: flex; flex-direction: column; gap: 8px; max-height: 420px; overflow-y: auto;">
                    <div style="text-align:center; color: #64748b; font-size: 12px; padding: 14px;">
                        Đang tải lịch sử nhiên liệu...
                    </div>
                </div>
            </div>
            <!-- TAB CON 3: XEM LẠI ePASS RIÊNG -->
            <div id="panelXemEpass" class="KHUNG-CON-TRONG-TAB" style="display: none;">
                <h3 style="font-size: 15px; color: #0284c7; font-weight: 700; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px; margin-bottom: 10px; display: flex; align-items: center; justify-content: space-between; margin-top: 0;">
                    <span>💳 LỊCH SỬ ePASS</span>
                    <span id="tongTienXemEpass" style="font-size: 12px; font-weight: 700; color: #0284c7;">0 đ</span>
                </h3>
                <div style="display: flex; gap: 6px; margin-bottom: 10px; flex-wrap: wrap; align-items: center;">
                    <div class="hop-chon-thang-vc">
                        <span style="font-size: 12px;">📅</span>
                        <span id="labelThangXemEpass" style="font-weight: 600; font-size: 11px; color: #1e293b; white-space: nowrap;">11/2026</span>
                        <input type="month" id="thangXemEpass" onchange="dongBoThangVanChuyen(this.value)" class="input-an-thang-vc" />
                    </div>
                    <select id="filterXeXemEpass" onchange="dongBoXeVanChuyen(this.value)" style="flex: 1; min-width: 120px; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 12px; font-weight: 600; background: #fff; color: #1e293b;">
                        <option value="">-- Tất cả xe --</option>
                        <option value="65C-06126">65C-06126</option>
                        <option value="65C-12290">65C-12290</option>
                        <option value="65H-02591">65H-02591</option>
                    </select>
                    <button type="button" onclick="xemLaiDanhSachEpass()" style="padding: 8px 12px; border: none; border-radius: 8px; background: #0284c7; color: #fff; font-size: 12px; font-weight: 700; cursor: pointer; white-space: nowrap;">
                        <i class="fa-solid fa-rotate"></i> Tải
                    </button>
                </div>
                <div id="danhSachXemEpass" style="display: flex; flex-direction: column; gap: 8px; max-height: 420px; overflow-y: auto;">
                    <div style="text-align:center; color: #64748b; font-size: 12px; padding: 14px;">
                        Đang tải lịch sử ePASS...
                    </div>
                </div>
            </div>
            <!-- TAB CON 4: XEM LẠI BẾN - CẦU - PHÀ RIÊNG -->
            <div id="panelXemBcp" class="KHUNG-CON-TRONG-TAB" style="display: none;">
                <h3 style="font-size: 15px; color: #0f766e; font-weight: 700; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px; margin-bottom: 10px; display: flex; align-items: center; justify-content: space-between; margin-top: 0;">
                    <span>🚢 LỊCH SỬ BẾN - CẦU - PHÀ</span>
                    <span id="tongTienXemBcp" style="font-size: 12px; font-weight: 700; color: #0f766e;">0 đ</span>
                </h3>
                <div style="display: flex; gap: 6px; margin-bottom: 10px; flex-wrap: wrap; align-items: center;">
                    <div class="hop-chon-thang-vc">
                        <span style="font-size: 12px;">📅</span>
                        <span id="labelThangXemBcp" style="font-weight: 600; font-size: 11px; color: #1e293b; white-space: nowrap;">11/2026</span>
                        <input type="month" id="thangXemBcp" onchange="dongBoThangVanChuyen(this.value)" class="input-an-thang-vc" />
                    </div>
                    <select id="filterXeXemBcp" onchange="dongBoXeVanChuyen(this.value)" style="flex: 1; min-width: 120px; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 12px; font-weight: 600; background: #fff; color: #1e293b;">
                        <option value="">-- Tất cả xe --</option>
                        <option value="65C-06126">65C-06126</option>
                        <option value="65C-12290">65C-12290</option>
                        <option value="65H-02591">65H-02591</option>
                    </select>
                    <button type="button" onclick="xemLaiDanhSachBcp()" style="padding: 8px 12px; border: none; border-radius: 8px; background: #0f766e; color: #fff; font-size: 12px; font-weight: 700; cursor: pointer; white-space: nowrap;">
                        <i class="fa-solid fa-rotate"></i> Tải
                    </button>
                </div>
                <div id="danhSachXemBcp" style="display: flex; flex-direction: column; gap: 8px; max-height: 420px; overflow-y: auto;">
                    <div style="text-align:center; color: #64748b; font-size: 12px; padding: 14px;">
                        Đang tải lịch sử Bến - Cầu - Phà...
                    </div>
                </div>
            </div>
            <!-- TAB CON 5: PHÍ TỈNH (TÀI XẾ & GIAO NHẬN) -->
            <div id="panelXemPhiTinh" class="KHUNG-CON-TRONG-TAB" style="display: none;">
                <div class="hang-tong-phi-tinh">
                    <div class="tong-vai-tro-phi-tinh-nhom">
                        <span style="color: #5b21b6;">Tài xế: <span id="tongPhiTinhTaiXe">0 đ</span></span>
                        <span style="color: #0e7490;">Giao nhận: <span id="tongPhiTinhGiaoNhan">0 đ</span></span>
                    </div>
                    <span style="color: #7c3aed; font-size: 12px; font-weight: 700; display: inline-flex; align-items: center; gap: 4px;">
                        <i class="fa-solid fa-coins"></i> Tổng: <span id="tongTienXemPhiTinh">0 đ</span>
                    </span>
                </div>
                <div class="bo-loc-phi-tinh-grid">
                    <div class="bo-loc-phi-tinh-thang">
                        <div class="hop-chon-thang-vc">
                            <span style="font-size: 12px;">📅</span>
                            <span id="labelThangXemPhiTinh" style="font-weight: 600; font-size: 11px; color: #1e293b; white-space: nowrap;">11/2026</span>
                            <input type="month" id="thangXemPhiTinh" onchange="dongBoThangVanChuyen(this.value)" class="input-an-thang-vc" />
                        </div>
                    </div>
                    <div class="bo-loc-phi-tinh-vaitro">
                        <select id="filterVaiTroPhiTinh" aria-label="Xem theo vai trò">
                            <option value="tat-ca">TX & GN</option>
                            <option value="tai-xe">Tài xế</option>
                            <option value="giao-nhan">Giao nhận</option>
                        </select>
                    </div>
                    <div class="bo-loc-phi-tinh-nhanvien">
                        <select id="filterNhanVienXemPhiTinh" aria-label="Tên nhân viên">
                            <option value="">Tất cả nhân viên</option>
                        </select>
                    </div>
                    <button type="button" id="btnTaiPhiTinh" onclick="xemLaiDanhSachPhiTinh(true, true)" class="nut-tai-phi-tinh" title="Tải dữ liệu">
                        <i class="fa-solid fa-rotate"></i> Tải
                    </button>
                    <button type="button" id="btnInPdfPhiTinh" onclick="inPdfBangKePhiTinh()" class="nut-in-pdf-phi-tinh" title="In PDF" aria-label="In PDF">
                        <i class="fa-solid fa-file-pdf"></i>
                    </button>
                </div>
                <div id="danhSachXemPhiTinh">
                    <div style="text-align:center; color: #64748b; font-size: 12px; padding: 14px;">
                        Đang tải dữ liệu phí tỉnh...
                    </div>
                </div>
            </div>
            <!-- TAB CON 6: PHÂN BỔ CHI PHÍ VẬN CHUYỂN (SƠN / TBVS) -->
            <div id="panelPhanBo" class="KHUNG-CON-TRONG-TAB" style="display: none;">
                <h3 style="font-size: 15px; color: #0f172a; font-weight: 700; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px; margin-bottom: 10px; display: flex; align-items: center; justify-content: space-between; margin-top: 0;">
                    <span>📊 PHÂN BỔ CHI PHÍ VẬN CHUYỂN (SƠN / TBVS)</span>
                </h3>
                <div style="display: flex; gap: 6px; margin-bottom: 10px; flex-wrap: wrap; align-items: center;">
                    <div class="hop-chon-thang-vc">
                        <span style="font-size: 12px;">📅</span>
                        <span id="labelThangPhanBo" style="font-weight: 600; font-size: 11px; color: #1e293b; white-space: nowrap;">11/2026</span>
                        <input type="month" id="thangPhanBo" onchange="dongBoThangVanChuyen(this.value)" class="input-an-thang-vc" />
                    </div>
                    <select id="filterXePhanBo" onchange="dongBoXeVanChuyen(this.value)" style="flex: 1; min-width: 120px; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 12px; font-weight: 600; background: #fff; color: #1e293b;">
                        <option value="">-- Tất cả xe --</option>
                        <option value="65C-06126">65C-06126</option>
                        <option value="65C-12290">65C-12290</option>
                        <option value="65H-02591">65H-02591</option>
                    </select>
                    <button type="button" id="btnTaiPhanBo" onclick="taiLaiDuLieuPhanBo(true)" style="padding: 8px 12px; border: none; border-radius: 8px; background: #0f172a; color: #fff; font-size: 12px; font-weight: 700; cursor: pointer; white-space: nowrap;">
                        <i class="fa-solid fa-rotate"></i> Tải
                    </button>
                </div>
                <div id="noiDungTabPhanBo">
                    <div style="text-align:center; color: #64748b; font-size: 12px; padding: 14px;">
                        Bấm <b>Tải</b> hoặc chuyển sang tab <b>PHÂN BỔ</b> để xem dữ liệu...
                    </div>
                </div>
            </div>
        </div>
    </div>
    <nav class="MENU-DUOI">
        <div class="MENU-item active" data-tab="home"> <i class="fa-solid fa-house"></i> <span>HOME</span> </div>
        <div class="MENU-item" data-tab="bao-cao"> <i class="fa-solid fa-chart-pie"></i> <span>Báo cáo</span> </div>
        <div class="MENU-item add-btn" data-tab="them-moi"> <i class="fa-solid fa-plus"></i> </div>
        <div class="MENU-item" data-tab="kho"> <i class="fa-solid fa-boxes-stacked"></i> <span>Kho</span> </div>
        <div class="MENU-item" data-tab="van-chuyen"> <i class="fa-solid fa-car-side"></i> <span>Vận chuyển</span> </div>
    </nav>
    <script>
        function capNhatTrangThaiTab(btns, activeBtn) {
            btns.forEach((btn) => {
                if (!btn) return;
                btn.classList.toggle('active', btn === activeBtn);
            });
        }
        window.chuyenTabBaoCao = function(tabName) {
            const panelSldt = document.getElementById('panelBaoCaoSLDT');
            const panelVc = document.getElementById('panelBaoCaoVC');
            const panelKho = document.getElementById('panelBaoCaoKho');
            const btnSldt = document.getElementById('tabBtnBaoCaoSLDT');
            const btnVc = document.getElementById('tabBtnBaoCaoVC');
            const btnKho = document.getElementById('tabBtnBaoCaoKho');
            if (!panelSldt || !panelVc || !panelKho) return;
            panelSldt.style.display = tabName === 'sldt' ? 'block' : 'none';
            panelVc.style.display = tabName === 'van-chuyen' ? 'block' : 'none';
            panelKho.style.display = tabName === 'kho' ? 'block' : 'none';
            const mapBtn = {
                'sldt': btnSldt,
                'van-chuyen': btnVc,
                'kho': btnKho
            };
            capNhatTrangThaiTab([btnSldt, btnVc, btnKho], mapBtn[tabName] || btnSldt);
            if (tabName === 'van-chuyen' && typeof window.khoiChayBaoCaoVanChuyen === 'function') {
                window.khoiChayBaoCaoVanChuyen(false);
            } else if (tabName === 'kho' && typeof window.khoiChayBaoCaoKho === 'function') {
                window.khoiChayBaoCaoKho(false);
            }
            if (typeof window.capNhatHienThiNutAiVC === 'function') {
                window.capNhatHienThiNutAiVC();
            }
        };
        window.chuyenTabNhapLieu = function(tabName) {
            const panelChiPhi = document.getElementById('panelNhapChiPhi');
            const panelNhienLieu = document.getElementById('panelNhapNhienLieu');
            const panelEpass = document.getElementById('panelNhapEpass');
            const panelBcp = document.getElementById('panelNhapBcp');
            const btnChiPhi = document.getElementById('tabBtnChiPhi');
            const btnNhienLieu = document.getElementById('tabBtnNhienLieu');
            const btnEpass = document.getElementById('tabBtnEpass');
            const btnBcp = document.getElementById('tabBtnBcp');
            if (!panelChiPhi || !panelNhienLieu || !panelEpass || !panelBcp || !btnChiPhi || !btnNhienLieu || !btnEpass || !btnBcp) return;
            panelChiPhi.style.display = tabName === 'chi-phi' ? 'block' : 'none';
            panelNhienLieu.style.display = tabName === 'nhien-lieu' ? 'block' : 'none';
            panelEpass.style.display = tabName === 'epass' ? 'block' : 'none';
            panelBcp.style.display = tabName === 'bcp' ? 'block' : 'none';
            const mapBtn = {
                'chi-phi': btnChiPhi,
                'nhien-lieu': btnNhienLieu,
                'epass': btnEpass,
                'bcp': btnBcp
            };
            capNhatTrangThaiTab([btnChiPhi, btnNhienLieu, btnEpass, btnBcp], mapBtn[tabName] || btnChiPhi);
        };
        window.chuyenTabVanChuyen = function(tabName) {
            const panelVc = document.getElementById('panelVanChuyen');
            const panelNl = document.getElementById('panelXemNhienLieu');
            const panelEpass = document.getElementById('panelXemEpass');
            const panelBcp = document.getElementById('panelXemBcp');
            const panelPhiTinh = document.getElementById('panelXemPhiTinh');
            const panelPhanBo = document.getElementById('panelPhanBo');
            const btnVc = document.getElementById('tabBtnVanChuyen');
            const btnNl = document.getElementById('tabBtnXemNhienLieu');
            const btnEpass = document.getElementById('tabBtnXemEpass');
            const btnBcp = document.getElementById('tabBtnXemBcp');
            const btnPhiTinh = document.getElementById('tabBtnXemPhiTinh');
            const btnPhanBo = document.getElementById('tabBtnPhanBo');
            if (!panelVc || !panelNl || !panelEpass || !panelBcp || !panelPhiTinh || !panelPhanBo || !btnVc || !btnNl || !btnEpass || !btnBcp || !btnPhiTinh || !btnPhanBo) return;
            panelVc.style.display = tabName === 'van-chuyen' ? 'block' : 'none';
            panelNl.style.display = tabName === 'xem-nhien-lieu' ? 'block' : 'none';
            panelEpass.style.display = tabName === 'xem-epass' ? 'block' : 'none';
            panelBcp.style.display = tabName === 'xem-bcp' ? 'block' : 'none';
            panelPhiTinh.style.display = tabName === 'xem-phi-tinh' ? 'block' : 'none';
            panelPhanBo.style.display = tabName === 'phan-bo' ? 'block' : 'none';
            const mapBtn = {
                'van-chuyen': btnVc,
                'xem-nhien-lieu': btnNl,
                'xem-epass': btnEpass,
                'xem-bcp': btnBcp,
                'xem-phi-tinh': btnPhiTinh,
                'phan-bo': btnPhanBo
            };
            capNhatTrangThaiTab([btnVc, btnNl, btnEpass, btnBcp, btnPhiTinh, btnPhanBo], mapBtn[tabName] || btnVc);
            if (tabName === 'xem-nhien-lieu' && typeof window.xemLaiDanhSachNhienLieu === 'function') {
                window.xemLaiDanhSachNhienLieu();
            } else if (tabName === 'xem-epass' && typeof window.xemLaiDanhSachEpass === 'function') {
                window.xemLaiDanhSachEpass();
            } else if (tabName === 'xem-bcp' && typeof window.xemLaiDanhSachBcp === 'function') {
                window.xemLaiDanhSachBcp();
            } else if (tabName === 'xem-phi-tinh' && typeof window.xemLaiDanhSachPhiTinh === 'function') {
                window.xemLaiDanhSachPhiTinh(false, true);
            } else if (tabName === 'phan-bo' && typeof window.taiLaiDuLieuPhanBo === 'function') {
                window.taiLaiDuLieuPhanBo(false);
            }
        };
        window.dongBoThangVanChuyen = function(thangVal) {
            const pairs = [
                { input: 'thangVanChuyen', label: 'labelThangNamVC' },
                { input: 'thangXemNhienLieu', label: 'labelThangXemNhienLieu' },
                { input: 'thangXemEpass', label: 'labelThangXemEpass' },
                { input: 'thangXemBcp', label: 'labelThangXemBcp' },
                { input: 'thangXemPhiTinh', label: 'labelThangXemPhiTinh' },
                { input: 'thangPhanBo', label: 'labelThangPhanBo' }
            ];
            const textThang = /^\d{4}-\d{2}$/.test(thangVal)
                ? `${thangVal.split('-')[1]}/${thangVal.split('-')[0]}`
                : '';
            pairs.forEach(({ input, label }) => {
                const el = document.getElementById(input);
                if (el && el.value !== thangVal) {
                    el.value = thangVal;
                }
                const lbl = document.getElementById(label);
                if (lbl && textThang) {
                    lbl.textContent = textThang;
                }
            });
            if (typeof window.xemLaiDanhSachNhienLieu === 'function') {
                window.xemLaiDanhSachNhienLieu();
            }
            if (typeof window.xemLaiDanhSachEpass === 'function') {
                window.xemLaiDanhSachEpass();
            }
            if (typeof window.xemLaiDanhSachBcp === 'function') {
                window.xemLaiDanhSachBcp();
            }
            if (typeof window.xemLaiDanhSachPhiTinh === 'function') {
                window.xemLaiDanhSachPhiTinh(false, true);
            }
            if (document.getElementById('panelPhanBo')?.style.display === 'block' && typeof window.taiLaiDuLieuPhanBo === 'function') {
                window.taiLaiDuLieuPhanBo(false);
            }
        };
        window.dongBoXeVanChuyen = function(xeVal) {
            const ids = ['filterPhuongTien', 'filterXeXemNhienLieu', 'filterXeXemEpass', 'filterXeXemBcp', 'filterXePhanBo'];
            ids.forEach((id) => {
                const el = document.getElementById(id);
                if (el && el.value !== xeVal) {
                    el.value = xeVal;
                }
            });
            if (typeof window.xemLaiDanhSachNhienLieu === 'function') {
                window.xemLaiDanhSachNhienLieu();
            }
            if (typeof window.xemLaiDanhSachEpass === 'function') {
                window.xemLaiDanhSachEpass();
            }
            if (typeof window.xemLaiDanhSachBcp === 'function') {
                window.xemLaiDanhSachBcp();
            }
            if (typeof window.xemLaiDanhSachPhiTinh === 'function') {
                window.xemLaiDanhSachPhiTinh(false, true);
            }
            if (document.getElementById('panelPhanBo')?.style.display === 'block' && typeof window.taiLaiDuLieuPhanBo === 'function') {
                window.taiLaiDuLieuPhanBo(false);
            }
        };
        window.taiLaiDuLieuPhanBo = function(batBuocTaiLai = false) {
            const bienSoLoc =
                document.getElementById('filterXePhanBo')?.value.trim() ||
                document.getElementById('filterPhuongTien')?.value.trim() ||
                '';
            const tuKhoaLoc = document.getElementById('inputTimKiemTuDo')?.value.trim() || '';
            const dsDon = Array.isArray(window._cachedVanChuyenData) ? window._cachedVanChuyenData : [];
            if (batBuocTaiLai) {
                document.getElementById('btnTaiLichSuVC')?.click();
            }
            if (typeof window.renderTabPhanBo === 'function') {
                window.renderTabPhanBo({
                    containerId: 'noiDungTabPhanBo',
                    dsDonVanChuyen: dsDon,
                    bienSoLoc,
                    tuKhoaLoc,
                    batBuocTaiLai
                });
            }
        };
    </script>
    <!-- Khởi tạo Firebase -->
    <script type="module">
        import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
        import { getFirestore } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
        const firebaseConfig = {
            apiKey: "AIzaSyA4N3-5OhkDXZV8Yw-TEymODHuv_-QwPGU",
            authDomain: "hamaco-tms-ac51b.firebaseapp.com",
            projectId: "hamaco-tms-ac51b",
            storageBucket: "hamaco-tms-ac51b.firebasestorage.app",
            messagingSenderId: "593078964705",
            appId: "1:593078964705:web:44302d0eb998c2c27542a0"
        };
        const app = initializeApp(firebaseConfig);
        window.db = getFirestore(app);
    </script>
    <script type="module" src="BAOCAO-SLDT.JS"></script>
    <script type="module" src="BAOCAO-VANCHUYEN.JS"></script>
    <script type="module" src="BAOCAO-KHO.JS"></script>
    <script type="module" src="HOACHTOAN-CHIPHI.JS"></script>
    <script type="module" src="LICHSU-VANCHUYEN.JS"></script>
    <script type="module" src="DO-NHIEN-LIEU.JS"></script>
    <script type="module" src="XEM-NHIEN-LIEU.JS"></script>
    <script type="module" src="EPASS.JS"></script>
    <script type="module" src="BEN-CAU-PHA.JS"></script>
    <script type="module" src="PHITINH.JS"></script>
</body>
</html>
