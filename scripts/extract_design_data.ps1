param(
    [string]$SourceDir = "c:\Users\phant\OneDrive\Documents\game tt",
    [string]$ProjectRoot = "c:\Users\phant\OneDrive\Documents\game tt\phieu-luu-ki-ao"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

Add-Type -AssemblyName System.IO.Compression.FileSystem
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Write-Utf8Json($path, $obj, [int]$depth = 10) {
    $dir = [System.IO.Path]::GetDirectoryName($path)
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
    $json = $obj | ConvertTo-Json -Depth $depth
    [System.IO.File]::WriteAllText($path, $json, $utf8NoBom)
}

function Write-Utf8Text($path, $text) {
    $dir = [System.IO.Path]::GetDirectoryName($path)
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
    [System.IO.File]::WriteAllText($path, $text, $utf8NoBom)
}

$xlsxPath = Join-Path $SourceDir "Cap_va_chi_so_9999lv.xlsx"
if (-not (Test-Path $xlsxPath)) { throw "Khong tim thay file Excel: $xlsxPath" }

$tempExcel = Join-Path ([System.IO.Path]::GetTempPath()) ("plka_excel_" + [Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force -Path $tempExcel | Out-Null

try {
    $zip = [System.IO.Compression.ZipFile]::OpenRead($xlsxPath)
    try {
        foreach ($entry in $zip.Entries) {
            if ($entry.FullName -notlike "*/") {
                $target = Join-Path $tempExcel ($entry.FullName -replace '/', '\')
                $tDir = [System.IO.Path]::GetDirectoryName($target)
                if (-not (Test-Path $tDir)) { New-Item -ItemType Directory -Force -Path $tDir | Out-Null }
                [System.IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $target, $true)
            }
        }
    } finally {
        $zip.Dispose()
    }

    # 1. Parse Sheet 4 (Cấu hình) -> balance_config.json
    [xml]$s4 = Get-Content (Join-Path $tempExcel "xl\worksheets\sheet4.xml") -Encoding UTF8
    $ns4 = New-Object System.Xml.XmlNamespaceManager($s4.NameTable)
    $ns4.AddNamespace("s", "http://schemas.openxmlformats.org/spreadsheetml/2006/main")

    function Get-CellVal($xmlDoc, $nsMgr, $cellRef) {
        $node = $xmlDoc.SelectSingleNode("//s:c[@r='$cellRef']", $nsMgr)
        if (-not $node) { return $null }
        $is = $node.SelectSingleNode("./s:is", $nsMgr)
        if ($is) { return $is.InnerText }
        $v = $node.SelectSingleNode("./s:v", $nsMgr)
        if ($v) { return $v.InnerText }
        return $null
    }

    $baseAtk = [int](Get-CellVal $s4 $ns4 "B4")
    $realmMult = [double](Get-CellVal $s4 $ns4 "B5")
    $hpMult = [int](Get-CellVal $s4 $ns4 "B6")
    $subFactor = [double](Get-CellVal $s4 $ns4 "B7")
    $supBase = [int](Get-CellVal $s4 $ns4 "B8")

    $realms = @()
    for ($r = 11; $r -le 24; $r++) {
        $realms += [ordered]@{
            index      = [int](Get-CellVal $s4 $ns4 "A$r")
            name       = (Get-CellVal $s4 $ns4 "B$r")
            startLevel = [int](Get-CellVal $s4 $ns4 "C$r")
            endLevel   = [int](Get-CellVal $s4 $ns4 "D$r")
            world      = (Get-CellVal $s4 $ns4 "E$r")
        }
    }

    $haSubNames = @()
    $tienSubNames = @()
    for ($r = 11; $r -le 14; $r++) {
        $haSubNames += (Get-CellVal $s4 $ns4 "J$r")
        $tienSubNames += (Get-CellVal $s4 $ns4 "K$r")
    }

    $balanceConfig = [ordered]@{
        dataVersion = "1.0.0"
        sourceFile  = "Cap_va_chi_so_9999lv.xlsx"
        maxLevel    = 9999
        formulas    = [ordered]@{
            baseAtkPerLevel           = $baseAtk
            realmAtkMultiplier        = [ordered]@{ num = 8; den = 5; decimal = $realmMult }
            hpPerAtk                  = $hpMult
            subRealmFactor            = [ordered]@{ num = 17; den = 20; decimal = $subFactor; appliesOnlySameMajorRealm = $true }
            majorRealmSuppressionBase = $supBase
            minDamage                 = 1
            unlimitedMajorSuppression = $true
        }
        subRealmNames = [ordered]@{
            luyenKhiPrefix = "Tầng "
            haGioi         = $haSubNames
            tienGioi       = $tienSubNames
        }
        realms = $realms
    }

    Write-Utf8Json (Join-Path $ProjectRoot "shared\balance\balance_config.json") $balanceConfig 8

    # 2. Parse Sheet 2 (Chỉ số) -> levels_9999.json (all 9,999 levels)
    $s2Path = Join-Path $tempExcel "xl\worksheets\sheet2.xml"
    $xr = [System.Xml.XmlReader]::Create($s2Path)
    $levelsList = New-Object System.Collections.Generic.List[object]
    $curRow = 0; $cCol = ""; $rowVals = @{}
    while ($xr.Read()) {
        if ($xr.NodeType -eq 'Element') {
            if ($xr.LocalName -eq 'row') {
                $curRow = [int]$xr.GetAttribute('r')
                $rowVals = @{}
            } elseif ($xr.LocalName -eq 'c' -and $curRow -ge 2) {
                $cCol = ($xr.GetAttribute('r') -replace '\d+', '')
            } elseif ($xr.LocalName -eq 'v' -and $curRow -ge 2) {
                $rowVals[$cCol] = $xr.ReadElementContentAsString()
            }
        } elseif ($xr.NodeType -eq 'EndElement' -and $xr.LocalName -eq 'row' -and $curRow -ge 2) {
            $levelsList.Add([ordered]@{
                level         = [int]$rowVals['A']
                realmIndex    = [int]$rowVals['B']
                realmName     = $rowVals['C']
                subRealmIndex = [int]$rowVals['D']
                subRealmName  = $rowVals['E']
                atk           = $rowVals['F']
                hp            = $rowVals['G']
            })
        }
    }
    $xr.Close()

    $levelsPayload = [ordered]@{
        dataVersion = "1.0.0"
        sourceSheet = "Chỉ số"
        totalLevels = $levelsList.Count
        levels      = $levelsList
    }
    Write-Utf8Json (Join-Path $ProjectRoot "shared\balance\levels_9999.json") $levelsPayload 6

    # 3. Parse Sheet 3 (Ma trận) -> suppression_matrix.json
    [xml]$s3 = Get-Content (Join-Path $tempExcel "xl\worksheets\sheet3.xml") -Encoding UTF8
    $ns3 = New-Object System.Xml.XmlNamespaceManager($s3.NameTable)
    $ns3.AddNamespace("s", "http://schemas.openxmlformats.org/spreadsheetml/2006/main")

    $colLetters = @('B','C','D','E','F','G','H','I','J','K','L','M','N','O')
    $matrixRows = @()
    for ($i = 0; $i -lt 14; $i++) {
        $rowIdx = 5 + $i
        $attackerRealm = $realms[$i].name
        $targets = @()
        for ($j = 0; $j -lt 14; $j++) {
            $cellRef = "$($colLetters[$j])$rowIdx"
            $valStr = Get-CellVal $s3 $ns3 $cellRef
            $diff = ($i + 1) - ($j + 1)
            $numStr = "1"; $denStr = "1"
            if ($diff -ge 0) {
                $numStr = ([System.Numerics.BigInteger]::Pow([System.Numerics.BigInteger]$supBase, $diff)).ToString()
            } else {
                $denStr = ([System.Numerics.BigInteger]::Pow([System.Numerics.BigInteger]$supBase, -$diff)).ToString()
            }
            $targets += [ordered]@{
                targetRealmIndex = $j + 1
                targetRealmName  = $realms[$j].name
                realmDiff        = $diff
                num              = $numStr
                den              = $denStr
                excelValue       = [double]$valStr
            }
        }
        $matrixRows += [ordered]@{
            attackerRealmIndex = $i + 1
            attackerRealmName  = $attackerRealm
            cells              = $targets
        }
    }
    $matrixPayload = [ordered]@{
        dataVersion = "1.0.0"
        sourceSheet = "Ma trận"
        base        = $supBase
        matrix      = $matrixRows
    }
    Write-Utf8Json (Join-Path $ProjectRoot "shared\balance\suppression_matrix.json") $matrixPayload 8

    # 4. Parse Sheet 1 (Mô phỏng) + Edge Cases -> simulation_cases.json
    [xml]$s1 = Get-Content (Join-Path $tempExcel "xl\worksheets\sheet1.xml") -Encoding UTF8
    $ns1 = New-Object System.Xml.XmlNamespaceManager($s1.NameTable)
    $ns1.AddNamespace("s", "http://schemas.openxmlformats.org/spreadsheetml/2006/main")

    $excelSimCase = [ordered]@{
        id                   = "excel_mo_phong_default"
        description          = "Ca mô phỏng mặc định từ sheet Mô phỏng (cấp 1000 đánh cấp 1500, hệ số 3)"
        attackerLevel        = [int](Get-CellVal $s1 $ns1 "B4")
        targetLevel          = [int](Get-CellVal $s1 $ns1 "B5")
        skillMultiplier      = [double](Get-CellVal $s1 $ns1 "B6")
        skillCoeffBps        = 30000
        ignoreOneSuppression = ((Get-CellVal $s1 $ns1 "B7") -eq "Có")
        expected             = [ordered]@{
            attackerRealmIndex    = [int](Get-CellVal $s1 $ns1 "B10")
            targetRealmIndex      = [int](Get-CellVal $s1 $ns1 "B11")
            attackerRealmName     = (Get-CellVal $s1 $ns1 "B12")
            targetRealmName       = (Get-CellVal $s1 $ns1 "B13")
            attackerSubRealmIndex = [int](Get-CellVal $s1 $ns1 "B14")
            targetSubRealmIndex   = [int](Get-CellVal $s1 $ns1 "B15")
            rawRealmDiff          = [int](Get-CellVal $s1 $ns1 "B16")
            effectiveRealmDiff    = [int](Get-CellVal $s1 $ns1 "B17")
            attackerAtk           = (Get-CellVal $s1 $ns1 "B20")
            targetHp              = (Get-CellVal $s1 $ns1 "B21")
            damagePerHit          = (Get-CellVal $s1 $ns1 "B22")
            hitsToKill            = (Get-CellVal $s1 $ns1 "B23")
            rating                = (Get-CellVal $s1 $ns1 "B24")
        }
    }

    $simCases = [ordered]@{
        dataVersion = "1.0.0"
        sourceSheet = "Mô phỏng"
        cases       = @(
            $excelSimCase,
            [ordered]@{
                id                   = "tuyet_tien_diet_the_underdog"
                description          = "Cấp 1000 đánh cấp 1500 với Tuyệt Tiên Diệt Thế (bỏ qua 1 bậc áp chế khi realmDiff < 0)"
                attackerLevel        = 1000
                targetLevel          = 1500
                skillMultiplier      = 3
                skillCoeffBps        = 30000
                ignoreOneSuppression = $true
                expected             = [ordered]@{
                    attackerRealmIndex    = 7
                    targetRealmIndex      = 8
                    rawRealmDiff          = -1
                    effectiveRealmDiff    = 0
                    attackerAtk           = "167772"
                    targetHp              = "4831836"
                    damagePerHit          = "503316"
                    hitsToKill            = "10"
                    rating                = "Cân bằng"
                }
            },
            [ordered]@{
                id                   = "same_major_realm_sub_diff"
                description          = "Cùng đại cảnh giới Trúc Cơ: cấp 14 (tiểu 1) đánh cấp 48 (tiểu 4), hệ số 1"
                attackerLevel        = 14
                targetLevel          = 48
                skillMultiplier      = 1
                skillCoeffBps        = 10000
                ignoreOneSuppression = $false
                expected             = [ordered]@{
                    attackerRealmIndex    = 2
                    targetRealmIndex      = 2
                    attackerSubRealmIndex = 1
                    targetSubRealmIndex   = 4
                    rawRealmDiff          = 0
                    effectiveRealmDiff    = 0
                    attackerAtk           = "224"
                    targetHp              = "9216"
                    damagePerHit          = "138"
                    hitsToKill            = "67"
                    rating                = "Khó khăn"
                }
            },
            [ordered]@{
                id                   = "bigint_max_suppression_9999_vs_1"
                description          = "Biên BigInt vượt Number.MAX_SAFE_INTEGER: cấp 9999 (Đạo Tổ) đánh cấp 1 (Luyện Khí), hệ số 10"
                attackerLevel        = 9999
                targetLevel          = 1
                skillMultiplier      = 10
                skillCoeffBps        = 100000
                ignoreOneSuppression = $false
                expected             = [ordered]@{
                    attackerRealmIndex    = 14
                    targetRealmIndex      = 1
                    rawRealmDiff          = 13
                    effectiveRealmDiff    = 13
                    attackerAtk           = "45031493"
                    targetHp              = "120"
                    damagePerHit          = "30220123394539520"
                    hitsToKill            = "1"
                    rating                = "Hạ rất nhanh"
                }
            },
            [ordered]@{
                id                   = "min_damage_floor_1_vs_9999"
                description          = "Sàn sát thương tối thiểu = 1: cấp 1 đánh cấp 9999"
                attackerLevel        = 1
                targetLevel          = 9999
                skillMultiplier      = 1
                skillCoeffBps        = 10000
                ignoreOneSuppression = $false
                expected             = [ordered]@{
                    attackerRealmIndex    = 1
                    targetRealmIndex      = 14
                    rawRealmDiff          = -13
                    effectiveRealmDiff    = -13
                    attackerAtk           = "10"
                    targetHp              = "540377916"
                    damagePerHit          = "1"
                    hitsToKill            = "540377916"
                    rating                = "Gần như không thể"
                }
            }
        )
    }
    Write-Utf8Json (Join-Path $ProjectRoot "shared\balance\simulation_cases.json") $simCases 8

    Write-Output "Excel extraction complete: 9999 levels, 14x14 matrix, 5 sim cases."
} finally {
    if (Test-Path $tempExcel) { Remove-Item -Recurse -Force $tempExcel }
}

# 5. Extract & organize all Word (.docx) images into client/public/assets/extracted/
$extractBase = Join-Path $ProjectRoot "client\public\assets\extracted"
$manifestEntries = New-Object System.Collections.Generic.List[object]

function Extract-DocxMediaMap($docxFileName, $mapping) {
    $docxPath = Join-Path $SourceDir $docxFileName
    if (-not (Test-Path $docxPath)) { throw "Khong tim thay file Word: $docxPath" }
    $zip = [System.IO.Compression.ZipFile]::OpenRead($docxPath)
    try {
        foreach ($item in $mapping) {
            $entryPath = "word/media/$($item.src)"
            $entry = $zip.GetEntry($entryPath)
            if (-not $entry) { throw "Khong tim thay media '$entryPath' trong '$docxFileName'" }
            $destPath = Join-Path $extractBase $item.dest
            $destDir = [System.IO.Path]::GetDirectoryName($destPath)
            if (-not (Test-Path $destDir)) { New-Item -ItemType Directory -Force -Path $destDir | Out-Null }
            [System.IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $destPath, $true)
            $manifestEntries.Add([ordered]@{
                id         = $item.id
                category   = $item.category
                label      = $item.label
                sourceDoc  = $docxFileName
                sourceMedia= $item.src
                relativePath = ("assets/extracted/" + ($item.dest -replace '\\', '/'))
            })
        }
    } finally {
        $zip.Dispose()
    }
}

Extract-DocxMediaMap "UI Icon 1.docx" @(
    @{ id="ui_kim_co_materials"; category="ui"; label="Icon 7 nguyên liệu Kim Cô & Vé Thiên Cung"; src="image1.png"; dest="ui\kim_co_materials_and_ticket.png" },
    @{ id="ui_kim_co_skills";    category="ui"; label="Icon 2 Pháp Tướng & 4 kỹ năng Kim Cô Bổng"; src="image2.png"; dest="ui\kim_co_stances_and_skills.png" },
    @{ id="ui_lobby_forge_hud";  category="ui"; label="Bố cục UI Sảnh Chờ, Lò Rèn & cụm kỹ năng"; src="image3.png"; dest="ui\lobby_forge_hud_layout.png" }
)

Extract-DocxMediaMap "UI Icon 2.docx" @(
    @{ id="map_thien_cung";   category="map"; label="Bản đồ Thiên Cung (Sảnh chờ & Lò rèn)"; src="image1.png"; dest="maps\map_thien_cung.png" },
    @{ id="map_hoa_qua_son";  category="map"; label="Bản đồ Hoa Quả Sơn"; src="image2.png"; dest="maps\map_hoa_qua_son.png" }
)

Extract-DocxMediaMap "UI Icon 3.docx" @(
    @{ id="map_hoa_diem_son"; category="map"; label="Bản đồ Hỏa Diệm Sơn"; src="image1.png"; dest="maps\map_hoa_diem_son.png" },
    @{ id="map_hac_phong_son";category="map"; label="Bản đồ Hắc Phong Sơn"; src="image2.png"; dest="maps\map_hac_phong_son.png" }
)

Extract-DocxMediaMap "UI Icon 4.docx" @(
    @{ id="map_luu_sa_ha";    category="map"; label="Bản đồ Lưu Sa Hà"; src="image1.png"; dest="maps\map_luu_sa_ha.png" },
    @{ id="map_dong_hai";     category="map"; label="Bản đồ Đông Hải"; src="image2.png"; dest="maps\map_dong_hai.png" },
    @{ id="map_kim_si_linh";  category="map"; label="Bản đồ Kim Sí Lĩnh"; src="image3.png"; dest="maps\map_kim_si_linh.png" }
)

Extract-DocxMediaMap "UI Icon 5.docx" @(
    @{ id="arena_hac_phong_dai"; category="arena"; label="Đấu trường Đỉnh Hắc Phong Đài"; src="image1.png"; dest="arenas\arena_dinh_hac_phong_dai.png" },
    @{ id="arena_kim_si_dai";    category="arena"; label="Đấu trường Vân Đỉnh Kim Sí Đài"; src="image2.png"; dest="arenas\arena_van_dinh_kim_si_dai.png" },
    @{ id="arena_long_cung";     category="arena"; label="Đấu trường Long Cung Bảo Điện"; src="image3.png"; dest="arenas\arena_long_cung_bao_dien.png" }
)

Extract-DocxMediaMap "Nhu_Y_Kim_Co_Bong.docx" @(
    @{ id="wpn_kim_co_model";  category="weapon"; label="Mô hình 2D Như Ý Kim Cô Bổng"; src="f926ada5ec093d67c745d97f6d3d8a9a9097e2d0.png"; dest="weapons\kim_co_bong_model.png" },
    @{ id="wpn_kim_co_levels"; category="weapon"; label="Ngoại hình 5 cấp Như Ý Kim Cô Bổng"; src="staff_levels.png"; dest="weapons\kim_co_bong_5_levels.png" },
    @{ id="wpn_kim_co_skills"; category="weapon"; label="Hiệu ứng 6 kỹ năng Như Ý Kim Cô Bổng"; src="skill_effects.png"; dest="weapons\kim_co_bong_skill_effects.png" }
)

Extract-DocxMediaMap "No_Lien_Chau.docx" @(
    @{ id="wpn_nlc_model";  category="weapon"; label="Mô hình 2D Nỏ Liên Châu"; src="249e99cad6133ffbfe99d9f55af5328e341a6327.png"; dest="weapons\no_lien_chau_model.png" },
    @{ id="wpn_nlc_levels"; category="weapon"; label="Ngoại hình 5 cấp Nỏ Liên Châu"; src="nlc_levels.png"; dest="weapons\no_lien_chau_5_levels.png" },
    @{ id="wpn_nlc_skills"; category="weapon"; label="Hiệu ứng 6 kỹ năng Nỏ Liên Châu"; src="nlc_skills.png"; dest="weapons\no_lien_chau_skill_effects.png" }
)

Extract-DocxMediaMap "tru_tien_tu_kiem.docx" @(
    @{ id="wpn_tttk_models"; category="weapon"; label="Mô hình 4 thanh Tru Tiên Tứ Kiếm"; src="2e8a35b458350a2aa00071626622dd71b82009bd.png"; dest="weapons\tru_tien_tu_kiem_models.png" },
    @{ id="wpn_tttk_skills"; category="weapon"; label="12 hiệu ứng kỹ năng Tru Tiên Tứ Kiếm"; src="9edb315e114041c185489793b4bfcc0b91b1b7f7.png"; dest="weapons\tru_tien_tu_kiem_skill_effects.png" }
)

Extract-DocxMediaMap "Quai va Boss nang cap kim co.docx" @(
    @{ id="mob_yeu_lang";          category="monster"; label="Yêu Lang (Hoa Quả Sơn)"; src="8751e8dbe16477da2b0cda0181be0b62d721224f.jpg"; dest="monsters\mob_yeu_lang.jpg" },
    @{ id="mob_hoa_diem_yeu";      category="monster"; label="Hỏa Diệm Yêu (Hỏa Diệm Sơn)"; src="a6ebb189f5fde1b7c591e0a44ca6be17b3377de1.jpg"; dest="monsters\mob_hoa_diem_yeu.jpg" },
    @{ id="mob_sa_yeu_thuy_quai";  category="monster"; label="Sa Yêu Thủy Quái (Lưu Sa Hà)"; src="45a6d10fe3c29da864e895011c422671d44e04ec.jpg"; dest="monsters\mob_sa_yeu_thuy_quai.jpg" },
    @{ id="mob_hac_hung_tinh";     category="monster"; label="Hắc Hùng Tinh (Hắc Phong Sơn)"; src="53f93ae57bb351352ee066ad8f4cdf8b1c9eb882.jpg"; dest="monsters\mob_hac_hung_tinh.jpg" },
    @{ id="mob_ha_binh_giai_tuong";category="monster"; label="Hà Binh Giải Tướng (Đông Hải)"; src="c8dd281d4c90798d68718cf5732ade9bd5ebe15e.jpg"; dest="monsters\mob_ha_binh_giai_tuong.jpg" },
    @{ id="mob_kim_si_dai_bang";   category="monster"; label="Kim Sí Đại Bàng (Kim Sí Lĩnh)"; src="81b4e37227f59d85fc585bf0c3e5c647399ff8fd.jpg"; dest="monsters\mob_kim_si_dai_bang.jpg" },
    @{ id="boss_hac_phong_dai_vuong";   category="boss"; label="Boss 1 Hắc Phong Đại Vương"; src="70dc0796418fd2552f81917145f16b4a0719b14b.jpg"; dest="bosses\boss_hac_phong_dai_vuong.jpg" },
    @{ id="boss_kim_si_dai_bang_vuong"; category="boss"; label="Boss 2 Kim Sí Đại Bàng Vương"; src="9a1e858a97d546f9959200bb3eddff1d398dcb69.jpg"; dest="bosses\boss_kim_si_dai_bang_vuong.jpg" },
    @{ id="boss_dong_hai_long_vuong";   category="boss"; label="Boss 3 Đông Hải Long Vương"; src="dd7217cb28691b6200e5f4ebc734051b600e2c64.jpg"; dest="bosses\boss_dong_hai_long_vuong.jpg" },
    @{ id="fx_hoa_diem_vung_lua";   category="effect"; label="Hiệu ứng vũng lửa Hỏa Diệm Yêu"; src="89084ce0da6e17802fc0e23c375f0dcd937a375e.jpg"; dest="effects\fx_hoa_diem_vung_lua.jpg" },
    @{ id="fx_sa_yeu_an_cat";       category="effect"; label="Hiệu ứng ẩn cát Sa Yêu Thủy Quái"; src="9a957aaeafd51ffc9408bf74f150ba9a5007a682.jpg"; dest="effects\fx_sa_yeu_an_cat.jpg" },
    @{ id="fx_hac_hung_dap_dat";    category="effect"; label="Hiệu ứng đập đất Hắc Hùng Tinh"; src="68c1d341c2478a85ebce6446152f0cac63da721f.jpg"; dest="effects\fx_hac_hung_dap_dat.jpg" },
    @{ id="fx_giai_tuong_chan_don"; category="effect"; label="Hiệu ứng mai cua chặn đòn Hà Binh Giải Tướng"; src="fd6475104e7e3d2f15f4b021fba80e2872d63a63.jpg"; dest="effects\fx_giai_tuong_chan_don.jpg" },
    @{ id="fx_dai_bang_bo_nhao";    category="effect"; label="Hiệu ứng bổ nhào Kim Sí Đại Bàng"; src="7fff3b683bd71c93fe18ebd9a20bf815b6c0e5a9.jpg"; dest="effects\fx_dai_bang_bo_nhao.jpg" },
    @{ id="fx_boss1_choang_aoe";    category="effect"; label="Hiệu ứng choáng diện rộng Hắc Phong Đại Vương"; src="a025e6ddb93112b909f8dadb57ddf9e10531234c.jpg"; dest="effects\fx_boss1_choang_aoe.jpg" },
    @{ id="fx_boss2_gio_cuon";      category="effect"; label="Hiệu ứng gió cuốn Kim Sí Đại Bàng Vương"; src="a3234d7ca1cbc111bc2becff5fccc3141b36576b.jpg"; dest="effects\fx_boss2_gio_cuon.jpg" },
    @{ id="fx_boss3_song_than";     category="effect"; label="Hiệu ứng sóng thần Đông Hải Long Vương"; src="042d2fe2d9a6c6169527ae4ab78af55927e5a7af.jpg"; dest="effects\fx_boss3_song_than.jpg" },
    @{ id="fx_skill_dai_tuong_quet";category="effect"; label="Hiệu ứng Đại Tướng quét rộng"; src="ecf85d1836ded7f8f129b31fcb8740bef8668d7d.jpg"; dest="effects\fx_skill_dai_tuong_quet.jpg" },
    @{ id="fx_skill_dinh_hai_cham"; category="effect"; label="Hiệu ứng Định Hải Thần Châm"; src="4170b7bab8aee4324901be222d446743e2e99c24.jpg"; dest="effects\fx_skill_dinh_hai_cham.jpg" },
    @{ id="fx_skill_72_bien";       category="effect"; label="Hiệu ứng Thất Thập Nhị Biến phân thân"; src="33907caf0683bfad02d91a16f7be380f45de68c2.jpg"; dest="effects\fx_skill_72_bien.jpg" },
    @{ id="fx_skill_can_dau_van";   category="effect"; label="Hiệu ứng Cân Đẩu Vân Phi Kích"; src="b12eb183660e31bc112c90ebd897dc03b0224bef.jpg"; dest="effects\fx_skill_can_dau_van.jpg" },
    @{ id="fx_skill_dai_nao";       category="effect"; label="Hiệu ứng Đại Náo Thiên Cung"; src="806024eb2639cd7e01ba18618ac4468b0d3e1159.jpg"; dest="effects\fx_skill_dai_nao.jpg" }
)

Extract-DocxMediaMap "No_Lien_Chau boss va vat pham.docx" @(
    @{ id="sheet_nlc_p1"; category="doc_sheet"; label="Nỏ Liên Châu & Tứ Kiếm - Trang 1: Danh sách Quái & Boss Nỏ Liên Châu"; src="image1.png"; dest="doc_sheets\nlc_boss_page1.png" },
    @{ id="sheet_nlc_p2"; category="doc_sheet"; label="Nỏ Liên Châu - Trang 2: Nguyên liệu 5 cấp & Icon"; src="image2.png"; dest="doc_sheets\nlc_boss_page2.png" },
    @{ id="sheet_nlc_p3"; category="doc_sheet"; label="Nỏ Liên Châu - Trang 3: Mô hình Thiết Giáp Binh & Cơ Quan Khôi Lỗi"; src="image3.png"; dest="doc_sheets\nlc_boss_page3.png" },
    @{ id="sheet_nlc_p4"; category="doc_sheet"; label="Nỏ Liên Châu - Trang 4: Hiệu ứng kỹ năng quái & Tà Ảnh Tướng Quân"; src="image4.png"; dest="doc_sheets\nlc_boss_page4.png" },
    @{ id="sheet_nlc_p5"; category="doc_sheet"; label="Nỏ Liên Châu - Trang 5: Mô hình Boss 1 Hắc Giáp Đô Thống & Boss 2 Thiên Cơ Đại Sư"; src="image5.png"; dest="doc_sheets\nlc_boss_page5.png" },
    @{ id="sheet_nlc_p6"; category="doc_sheet"; label="Nỏ Liên Châu - Trang 6: Mô hình Boss 3 Huyễn Ảnh Cao Lỗ & hiệu ứng trận pháp"; src="image6.png"; dest="doc_sheets\nlc_boss_page6.png" },
    @{ id="sheet_nlc_p7"; category="doc_sheet"; label="Nỏ Liên Châu & Tứ Kiếm - Trang 7: Bản đồ Cổ Loa & Danh sách Boss Tứ Kiếm"; src="image7.png"; dest="doc_sheets\nlc_boss_page7.png" }
)

Extract-DocxMediaMap "Tru_Tien_Tu_Kiem boss va vat pham .docx" @(
    @{ id="sheet_tttk_p1"; category="doc_sheet"; label="Tru Tiên Tứ Kiếm - Trang 8: Chương cuối, Nguyên liệu & Icon Tứ Kiếm"; src="image1.png"; dest="doc_sheets\tttk_boss_page1.png" },
    @{ id="sheet_tttk_p2"; category="doc_sheet"; label="Tru Tiên Tứ Kiếm - Trang 9: Mô hình Boss Chương 1 Huyết Ma Tướng Quân"; src="image2.png"; dest="doc_sheets\tttk_boss_page2.png" },
    @{ id="sheet_tttk_p3"; category="doc_sheet"; label="Tru Tiên Tứ Kiếm - Trang 10: Mô hình Boss Chương 2 Mộc Linh Cổ Thụ"; src="image3.png"; dest="doc_sheets\tttk_boss_page3.png" },
    @{ id="sheet_tttk_p4"; category="doc_sheet"; label="Tru Tiên Tứ Kiếm - Trang 11: Mô hình Boss Chương 3 Thủy Long Vương"; src="image4.png"; dest="doc_sheets\tttk_boss_page4.png" },
    @{ id="sheet_tttk_p5"; category="doc_sheet"; label="Tru Tiên Tứ Kiếm - Trang 12: Mô hình Boss Chương 4 Ảnh Sát Tông Sư & VFX 4 Boss"; src="image5.png"; dest="doc_sheets\tttk_boss_page5.png" },
    @{ id="sheet_tttk_p6"; category="doc_sheet"; label="Tru Tiên Tứ Kiếm - Trang 13: Bản đồ 4 Chương & Quy tắc tỉ lệ rơi"; src="image6.png"; dest="doc_sheets\tttk_boss_page6.png" }
)

$manifest = [ordered]@{
    dataVersion        = "1.0.0"
    totalAssets        = $manifestEntries.Count
    deduplicatedSource = "Quai va boss_No_Lien_Chau_va_Tru_Tien_Tu_Kiem.docx (13 ảnh trùng khớp 100% với 2 file lẻ)"
    assets             = $manifestEntries
}
Write-Utf8Json (Join-Path $ProjectRoot "shared\configs\asset_manifest.json") $manifest 6

Write-Output "Extracted $($manifestEntries.Count) media assets into $extractBase"
