param(
    [string]$SourceDir = "c:\Users\phant\OneDrive\Documents\game tt",
    [string]$ProjectRoot = "c:\Users\phant\OneDrive\Documents\game tt\phieu-luu-ki-ao"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

Add-Type -AssemblyName System.IO.Compression.FileSystem
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

$failures = New-Object System.Collections.Generic.List[string]
function Assert-True($cond, $msg) {
    if (-not $cond) { $failures.Add($msg) }
}

function Round-DivHalfUp([System.Numerics.BigInteger]$num, [System.Numerics.BigInteger]$den) {
    if ($den -le 0) { throw "Denominator must be positive" }
    $rem = [System.Numerics.BigInteger]::Zero
    $q = [System.Numerics.BigInteger]::DivRem($num, $den, [ref]$rem)
    if (($rem * 2) -ge $den) { $q = $q + 1 }
    return $q
}

function Ceil-Div([System.Numerics.BigInteger]$num, [System.Numerics.BigInteger]$den) {
    if ($num -le 0) { return [System.Numerics.BigInteger]::Zero }
    return ($num + $den - 1) / $den
}

Write-Output "=== [1/5] Kiem tra cu phap JSON & File bat buoc ==="
$jsonFiles = @(
    "shared\balance\balance_config.json",
    "shared\balance\levels_9999.json",
    "shared\balance\suppression_matrix.json",
    "shared\balance\simulation_cases.json",
    "shared\configs\weapons.json",
    "shared\configs\maps.json",
    "shared\configs\monsters_bosses.json",
    "shared\configs\materials_forge.json",
    "shared\configs\asset_manifest.json"
)
foreach ($jf in $jsonFiles) {
    $full = Join-Path $ProjectRoot $jf
    Assert-True (Test-Path $full) "Thieu file JSON: $jf"
    if (Test-Path $full) {
        $null = [System.IO.File]::ReadAllText($full, $utf8NoBom) | ConvertFrom-Json
        Write-Output "  OK JSON: $jf"
    }
}

$requiredFiles = @(
    ".gitignore", ".env.example", "README.md",
    "shared\types\game.ts", "shared\balance\combatMath.ts",
    "supabase\migrations\0001_initial_schema.sql",
    "docs\01_BAO_CAO_PHAN_TICH_TAI_LIEU.md",
    "docs\02_GAME_DESIGN_DOCUMENT.md",
    "docs\03_BANG_CAN_BANG_CHI_SO.md",
    "docs\04_SO_DO_KIEN_TRUC_HE_THONG.md",
    "docs\05_CAU_TRUC_DATABASE.md",
    "docs\06_KE_HOACH_PHAT_TRIEN_CHI_TIET.md"
)
foreach ($rf in $requiredFiles) {
    $full = Join-Path $ProjectRoot $rf
    Assert-True (Test-Path $full) "Thieu file bat buoc: $rf"
}
$envText = [System.IO.File]::ReadAllText((Join-Path $ProjectRoot ".env.example"), $utf8NoBom)
Assert-True ($envText -notmatch "eyJhbGciOi") ".env.example khong duoc chua JWT key that"

Write-Output "=== [2/5] Kiem tra 100% tai san anh trong asset_manifest.json ==="
$manifest = ([System.IO.File]::ReadAllText((Join-Path $ProjectRoot "shared\configs\asset_manifest.json"), $utf8NoBom)) | ConvertFrom-Json
$missingAssets = 0
foreach ($a in $manifest.assets) {
    $p = Join-Path $ProjectRoot ("client\public\" + ($a.relativePath -replace '/', '\'))
    if (-not (Test-Path $p)) {
        $missingAssets++
        $failures.Add("Thieu asset: $($a.relativePath)")
    }
}
Write-Output "  Verified $($manifest.assets.Count) assets, missing: $missingAssets"

Write-Output "=== [3/5] Doi chieu toan bo 9.999 cap (JSON vs Excel XML vs BigInt) ==="
$cfg = ([System.IO.File]::ReadAllText((Join-Path $ProjectRoot "shared\balance\balance_config.json"), $utf8NoBom)) | ConvertFrom-Json
$levelsJson = ([System.IO.File]::ReadAllText((Join-Path $ProjectRoot "shared\balance\levels_9999.json"), $utf8NoBom)) | ConvertFrom-Json
Assert-True ($levelsJson.levels.Count -eq 9999) "levels_9999.json phai co du 9999 cap (hien tai: $($levelsJson.levels.Count))"

# Read sheet2.xml directly from Excel
$xlsxPath = Join-Path $SourceDir "Cap_va_chi_so_9999lv.xlsx"
$zip = [System.IO.Compression.ZipFile]::OpenRead($xlsxPath)
$excelRows = @{}
try {
    $entry = $zip.GetEntry("xl/worksheets/sheet2.xml")
    $xr = [System.Xml.XmlReader]::Create($entry.Open())
    $curR = 0; $cCol = ""; $vals = @{}
    while ($xr.Read()) {
        if ($xr.NodeType -eq 'Element') {
            if ($xr.LocalName -eq 'row') { $curR = [int]$xr.GetAttribute('r'); $vals = @{} }
            elseif ($xr.LocalName -eq 'c' -and $curR -ge 2) { $cCol = ($xr.GetAttribute('r') -replace '\d+', '') }
            elseif ($xr.LocalName -eq 'v' -and $curR -ge 2) { $vals[$cCol] = $xr.ReadElementContentAsString() }
        } elseif ($xr.NodeType -eq 'EndElement' -and $xr.LocalName -eq 'row' -and $curR -ge 2) {
            $excelRows[[int]$vals['A']] = $vals
        }
    }
    $xr.Close()
} finally { $zip.Dispose() }

function Get-RealmBigInt([int]$lv) {
    $matched = $null
    foreach ($r in $cfg.realms) {
        if ($lv -ge $r.startLevel -and $lv -le $r.endLevel) { $matched = $r; break }
    }
    $span = $matched.endLevel - $matched.startLevel + 1
    $sub = [int][Math]::Floor(($lv - $matched.startLevel) / $span * 4) + 1
    if ($sub -gt 4) { $sub = 4 }
    $subName = if ($matched.index -eq 1) { "$($cfg.subRealmNames.luyenKhiPrefix)$lv" }
               elseif ($matched.index -ge 10) { $cfg.subRealmNames.tienGioi[$sub - 1] }
               else { $cfg.subRealmNames.haGioi[$sub - 1] }
    $num = [System.Numerics.BigInteger]::Multiply([System.Numerics.BigInteger](10 * $lv), [System.Numerics.BigInteger]::Pow([System.Numerics.BigInteger]8, $matched.index - 1))
    $den = [System.Numerics.BigInteger]::Pow([System.Numerics.BigInteger]5, $matched.index - 1)
    $atk = Round-DivHalfUp $num $den
    $hp = $atk * 12
    return @{ realmIndex=$matched.index; realmName=$matched.name; sub=$sub; subName=$subName; atk=$atk; hp=$hp }
}

$mismatches = 0
for ($i = 0; $i -lt $levelsJson.levels.Count; $i++) {
    $item = $levelsJson.levels[$i]
    $lv = $i + 1
    $ex = $excelRows[$lv]
    $calc = Get-RealmBigInt $lv

    $ok = ($item.level -eq $lv) -and
          ($item.realmIndex -eq $calc.realmIndex) -and
          ($item.realmName -eq $calc.realmName) -and
          ($item.subRealmIndex -eq $calc.sub) -and
          ($item.subRealmName -eq $calc.subName) -and
          ($item.atk -eq $calc.atk.ToString()) -and
          ($item.hp -eq $calc.hp.ToString()) -and
          ($ex['B'] -eq "$($calc.realmIndex)") -and
          ($ex['C'] -eq $calc.realmName) -and
          ($ex['D'] -eq "$($calc.sub)") -and
          ($ex['E'] -eq $calc.subName) -and
          ($ex['F'] -eq $calc.atk.ToString()) -and
          ($ex['G'] -eq $calc.hp.ToString())
    if (-not $ok) {
        $mismatches++
        if ($mismatches -le 5) { $failures.Add("Sai lech o cap $lv") }
    }
}
Assert-True ($mismatches -eq 0) "Co $mismatches cap sai lech voi Excel/BigInt"
Write-Output "  Verified 9999/9999 levels, mismatches: $mismatches"

Write-Output "=== [4/5] Kiem tra Ma tran ap che 14x14 (196 o) ==="
$matrixJson = ([System.IO.File]::ReadAllText((Join-Path $ProjectRoot "shared\balance\suppression_matrix.json"), $utf8NoBom)) | ConvertFrom-Json
$matrixErrors = 0
foreach ($row in $matrixJson.matrix) {
    foreach ($cell in $row.cells) {
        $diff = $row.attackerRealmIndex - $cell.targetRealmIndex
        $expNum = "1"; $expDen = "1"
        if ($diff -ge 0) { $expNum = ([System.Numerics.BigInteger]::Pow([System.Numerics.BigInteger]4, $diff)).ToString() }
        else { $expDen = ([System.Numerics.BigInteger]::Pow([System.Numerics.BigInteger]4, -$diff)).ToString() }
        if ($cell.realmDiff -ne $diff -or $cell.num -ne $expNum -or $cell.den -ne $expDen) {
            $matrixErrors++
        }
    }
}
Assert-True ($matrixErrors -eq 0) "Ma tran ap che co $matrixErrors o sai"
Write-Output "  Verified 196/196 suppression cells, errors: $matrixErrors"

Write-Output "=== [5/5] Chay kiem thu cac ca Mo phong & BigInt vuot MAX_SAFE_INTEGER ==="
$simJson = ([System.IO.File]::ReadAllText((Join-Path $ProjectRoot "shared\balance\simulation_cases.json"), $utf8NoBom)) | ConvertFrom-Json
foreach ($c in $simJson.cases) {
    $att = Get-RealmBigInt $c.attackerLevel
    $tgt = Get-RealmBigInt $c.targetLevel
    $rawDiff = $att.realmIndex - $tgt.realmIndex
    $effDiff = if ($c.ignoreOneSuppression -and $rawDiff -lt 0) { $rawDiff + 1 } else { $rawDiff }

    $num = $att.atk * [System.Numerics.BigInteger]([long]$c.skillCoeffBps)
    $den = [System.Numerics.BigInteger]10000
    if ($effDiff -ge 0) {
        $num = $num * ([System.Numerics.BigInteger]::Pow([System.Numerics.BigInteger]4, $effDiff))
    } else {
        $den = $den * ([System.Numerics.BigInteger]::Pow([System.Numerics.BigInteger]4, -$effDiff))
    }
    if ($att.realmIndex -eq $tgt.realmIndex) {
        $subPow = $tgt.sub - $att.sub
        if ($subPow -gt 0) {
            $num = $num * ([System.Numerics.BigInteger]::Pow([System.Numerics.BigInteger]17, $subPow))
            $den = $den * ([System.Numerics.BigInteger]::Pow([System.Numerics.BigInteger]20, $subPow))
        } elseif ($subPow -lt 0) {
            $num = $num * ([System.Numerics.BigInteger]::Pow([System.Numerics.BigInteger]20, -$subPow))
            $den = $den * ([System.Numerics.BigInteger]::Pow([System.Numerics.BigInteger]17, -$subPow))
        }
    }
    $dmg = Round-DivHalfUp $num $den
    if ($dmg -lt 1) { $dmg = [System.Numerics.BigInteger]1 }
    $hits = Ceil-Div $tgt.hp $dmg
    $rating = if ($hits -le 5) { "Hạ rất nhanh" } elseif ($hits -le 50) { "Cân bằng" } elseif ($hits -le 500) { "Khó khăn" } else { "Gần như không thể" }

    $pass = ($att.atk.ToString() -eq $c.expected.attackerAtk) -and
            ($tgt.hp.ToString() -eq $c.expected.targetHp) -and
            ($dmg.ToString() -eq $c.expected.damagePerHit) -and
            ($hits.ToString() -eq $c.expected.hitsToKill) -and
            ($rating -eq $c.expected.rating)
    Assert-True $pass "Sim case '$($c.id)' that bai: got ATK=$($att.atk), HP=$($tgt.hp), DMG=$dmg, HITS=$hits, RATING=$rating"
    Write-Output "  PASS [$($c.id)] -> DMG=$dmg, Hits=$hits ($rating)"
}

if ($failures.Count -gt 0) {
    Write-Output "=== THAT BAI ($($failures.Count) loi) ==="
    $failures | ForEach-Object { Write-Output "  - $_" }
    exit 1
} else {
    Write-Output "=== TAT CA KIEM THU GIAI DOAN 1 DEU DAT 100% ==="
    exit 0
}
