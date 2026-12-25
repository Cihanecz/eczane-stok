# Eczane Stok — gözcü. Windows açılınca gizli başlar; Rx'e giriş yapılınca (saat fark etmez) günde bir kez toplayıcıyı çalıştırır; depoları günde 2 kez (08:30, 13:30) okur.
$KOK = "C:\EczaneStok"
$RX_ANA = "RxMediaPharma Eczane Y"   # ana pencere adı bununla başlar (Türkçe harfe güvenilmez; giriş ekranı eşleşmez)
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text;
public static class GZ {
  public delegate bool P(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(P f, IntPtr l);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  public static bool Var(string ad) { bool v = false; EnumWindows((h, l) => { if (IsWindowVisible(h)) { var s = new StringBuilder(256); GetWindowText(h, s, 256); if (s.ToString().StartsWith(ad)) { v = true; return false; } } return true; }, IntPtr.Zero); return v; }
  [StructLayout(LayoutKind.Sequential)] public struct SONG { public uint b; public uint t; }
  [DllImport("user32.dll")] public static extern bool GetLastInputInfo(ref SONG s);
  public static int BosSn() { var s = new SONG(); s.b = 8; if (!GetLastInputInfo(ref s)) return 0; return (int)(unchecked((uint)Environment.TickCount - s.t) / 1000); }   // fare/klavyeye kaç saniyedir dokunulmadı
}
"@
function Log($m) { Add-Content -Path (Join-Path $KOK "gozcu.txt") -Value ((Get-Date -Format "yyyy-MM-dd HH:mm:ss") + "  " + $m) -Encoding UTF8 }
# Gercekten gizli baslatma: pencere HIC olusmaz (Start-Process -WindowStyle Hidden kisa sure parlar).
# UseShellExecute=$false + CreateNoWindow=$true -> konsol penceresi acilmaz; islem nesnesi doner, HasExited takibi calisir.
function GizliBaslat([string]$arg) {
  try {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = "powershell.exe"; $psi.Arguments = $arg
    $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
    $psi.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden
    return [System.Diagnostics.Process]::Start($psi)
  } catch { return $null }
}
# Telefondan "sepete ekle" istekleri: bulutta bekleyen istek varsa toplayıcıyı "sepet" aşamasında çalıştır (15 sn'de bir bakılır)
$SB_URL = "https://crgfvsfncazexynzhwmo.supabase.co"
$SB_KEY = "sb_publishable_WqWzwvumk9pMhBoV6LeMMA_tEgvzbPw"
$script:jt = $null; $script:jtZaman = [datetime]::MinValue; $script:sepetPr = $null
function SepetBak {
  try {
    if ($script:sepetPr -and -not $script:sepetPr.HasExited) { return }
    if (-not $script:jt -or ((Get-Date) - $script:jtZaman).TotalMinutes -gt 45) {
      $g = Join-Path $KOK "giris.dat"; if (-not (Test-Path $g)) { return }
      $s = Get-Content $g -Encoding UTF8
      $sf = ConvertTo-SecureString $s[1].Trim()
      $duz = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sf))
      $govde = @{ email = $s[0].Trim(); password = $duz } | ConvertTo-Json
      $r = Invoke-RestMethod -Method Post -Uri "$SB_URL/auth/v1/token?grant_type=password" -Headers @{ apikey = $SB_KEY } -ContentType "application/json; charset=utf-8" -Body ([Text.Encoding]::UTF8.GetBytes($govde)) -TimeoutSec 30
      $script:jt = $r.access_token; $script:jtZaman = Get-Date
    }
    $o = Invoke-RestMethod -Uri "$SB_URL/rest/v1/ayar?anahtar=eq.sepet_istek&select=deger" -Headers @{ apikey = $SB_KEY; Authorization = "Bearer $($script:jt)" } -TimeoutSec 20
    if ($o -and "$($o[0].deger)" -match '"durum":"bekliyor"') {
      Log "Sepet isteği var, işleniyor"
      $script:sepetPr = GizliBaslat "-NoProfile -ExecutionPolicy Bypass -File `"$KOK\toplayici.ps1`" -Asama sepet"
    }
  } catch { $script:jt = $null }
}
# Sürekli açık sepet döngüsü (toplayici.ps1 -Asama sepetdongu): kapanırsa 15 sn içinde yeniden açılır
function SepetDonguBak {
  try {
    if ($script:sepetPr -and -not $script:sepetPr.HasExited) { return }
    if (-not (Test-Path (Join-Path $KOK "giris.dat"))) { return }
    $script:sepetPr = GizliBaslat "-NoProfile -ExecutionPolicy Bypass -File `"$KOK\toplayici.ps1`" -Asama sepetdongu"
  } catch { }
}
# OTOMATIK GUNCELLEME: 30 dk'da bir GitHub'daki son surume bakar; degismisse guncelle.ps1'i calistirir
# (guncelle.ps1 dosyalari indirir, surum.txt'yi yazar, gozcuyu yeniden baslatir). Elle komut gerekmez.
$GH_REPO = "Cihanecz/eczane-stok"
$script:gunSon = [datetime]::MinValue
function OtoGuncelle {
  try {
    if (((Get-Date) - $script:gunSon).TotalMinutes -lt 30) { return }
    $script:gunSon = Get-Date
    $sha = "$(Invoke-RestMethod -Uri "https://api.github.com/repos/$GH_REPO/commits/main" -Headers @{ Accept = "application/vnd.github.sha"; "User-Agent" = "EczaneStok" } -TimeoutSec 20)".Trim()
    if ($sha -notmatch '^[0-9a-f]{40}$') { return }
    $sf = Join-Path $KOK "surum.txt"
    $yerel = if (Test-Path $sf) { (Get-Content $sf -Raw).Trim() } else { "" }
    if ($yerel -eq $sha) { return }
    Log "Yeni surum bulundu ($($sha.Substring(0,7))), guncelleniyor"
    GizliBaslat "-NoProfile -ExecutionPolicy Bypass -File `"$KOK\guncelle.ps1`" -Repo $GH_REPO -Sha $sha" | Out-Null
  } catch { }
}
# EKSIK SGK FEED: rx-eksik.ps1 -DonguSn 3 SUREKLI calisir (3 sn'de bir sorgu, icerik degisince yazar = ANLIK).
# Kapanirsa 15 sn icinde yeniden acilir. Hicbir PC'de ek kurulum gerekmez: ana PC merkezi DB'yi okur, tum PC'ler gorur.
$script:eksikPr = $null
function EksikDonguBak {
  try {
    if ($script:eksikPr -and -not $script:eksikPr.HasExited) { return }      # dongu zaten calisiyor
    if (@(Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -match 'rx-eksik\.ps1' }).Count) { return }  # baska gozcu baslattiysa tekrar acma
    if (-not (Get-Process -Name "RxMediaPharmaEYS" -ErrorAction SilentlyContinue)) { return }
    if (-not (Test-Path (Join-Path $KOK "rx-eksik.ps1"))) { return }
    if (-not (Test-Path (Join-Path $KOK "giris.dat"))) { return }
    $script:eksikPr = GizliBaslat "-NoProfile -ExecutionPolicy Bypass -File `"$KOK\rx-eksik.ps1`" -DonguSn 3"
  } catch { }
}
# HASTA KART FEED: tum Rx hastalari -> hasta_kart (elden siparis oneri). Saatte bir yeter.
$script:kartSon = [datetime]::MinValue; $script:kartPr = $null
function RxKartBak {
  try {
    if ($script:kartPr -and -not $script:kartPr.HasExited) { return }
    if (((Get-Date) - $script:kartSon).TotalMinutes -lt 60) { return }
    if (-not (Get-Process -Name "RxMediaPharmaEYS" -ErrorAction SilentlyContinue)) { return }
    if (-not (Test-Path (Join-Path $KOK "rx-kart.ps1"))) { return }
    if (-not (Test-Path (Join-Path $KOK "giris.dat"))) { return }
    $script:kartSon = Get-Date
    $script:kartPr = GizliBaslat "-NoProfile -ExecutionPolicy Bypass -File `"$KOK\rx-kart.ps1`""
  } catch { }
}
# ALIM FEED: son alislar -> alim_son (web "geldi" otomatik). ~45 sn'de bir yeter.
$script:alimSon = [datetime]::MinValue; $script:alimPr = $null
function RxAlimBak {
  try {
    if ($script:alimPr -and -not $script:alimPr.HasExited) { return }
    if (((Get-Date) - $script:alimSon).TotalSeconds -lt 45) { return }
    if (-not (Test-Path (Join-Path $KOK "rx-alim.ps1"))) { return }
    if (-not (Test-Path (Join-Path $KOK "giris.dat"))) { return }
    $script:alimSon = Get-Date
    $script:alimPr = GizliBaslat "-NoProfile -ExecutionPolicy Bypass -File `"$KOK\rx-alim.ps1`""
  } catch { }
}
# YEDEK: günde bir kez, 18:00'den sonra (dün alınamadıysa sabah hemen). Rx'e ve ekrana dokunmaz.
$script:yedekSon = [datetime]::MinValue
function YedekBak {
  try {
    if (((Get-Date) - $script:yedekSon).TotalMinutes -lt 60) { return }
    if (-not (Test-Path (Join-Path $KOK "giris.dat"))) { return }
    $y = Join-Path $KOK "yedek"
    if (Test-Path (Join-Path $y ("yedek-" + (Get-Date).ToString("yyyy-MM-dd") + ".json.gz"))) { return }
    if ((Get-Date).Hour -lt 18 -and (Test-Path (Join-Path $y ("yedek-" + (Get-Date).AddDays(-1).ToString("yyyy-MM-dd") + ".json.gz")))) { return }
    $script:yedekSon = Get-Date
    GizliBaslat "-NoProfile -ExecutionPolicy Bypass -File `"$KOK\toplayici.ps1`" -Asama yedek" | Out-Null
  } catch { }
}
# AKŞAM YENİLEMESİ: 17:30-20:00 arası, sabahki toplama bittiyse ve bilgisayara 5 dakikadır dokunulmadıysa bir kez.
$aksam = @{ gun = ""; n = 0; son = [datetime]::MinValue }
function AksamBak {
  try {
    $s = Get-Date; $gun = $s.ToString("yyyy-MM-dd")
    if ($s.TimeOfDay.TotalHours -lt 17.5 -or $s.TimeOfDay.TotalHours -ge 20) { return }
    if (-not (Test-Path (Join-Path $KOK "tamam-$gun.txt")) -or (Test-Path (Join-Path $KOK "aksam-$gun.txt"))) { return }
    if ($aksam.gun -ne $gun) { $aksam.gun = $gun; $aksam.n = 0; $aksam.son = [datetime]::MinValue }
    if ($aksam.n -ge 2 -or ($s - $aksam.son).TotalMinutes -lt 20) { return }
    if ([GZ]::BosSn() -lt 300) { return }
    if (Get-Process -Name "LogonUI" -ErrorAction SilentlyContinue) { return }      # ekran kilitli
    if (-not (Get-Process -Name "RxMediaPharmaEYS" -ErrorAction SilentlyContinue) -or -not [GZ]::Var($RX_ANA)) { return }
    $aksam.n++; $aksam.son = $s
    Log "Akşam yenilemesi başlıyor (bilgisayar boşta)"
    $kod = (New-Object -ComObject WScript.Shell).Run("powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$KOK\toplayici.ps1`" -Asama aksam", 0, $true)
    Log "Akşam yenilemesi bitti, çıkış kodu $kod (deneme $($aksam.n))"
    if ($kod -eq 0) { Set-Content -Path (Join-Path $KOK "aksam-$gun.txt") -Value (Get-Date) }
  } catch { Log ("Akşam yenilemesi: " + $_.Exception.Message) }
}
# PENCERE PARLAMASIN: zamanlanmis gorev dogrudan powershell.exe calistirirsa siyah pencere bir an gorunur (-WindowStyle Hidden yetmez).
# Bize ait boyle gorevler wscript + gizli-gorev.vbs ile calisacak hale getirilir; saat, yetki ve ayarlari degismez, eski hali gorev-yedek klasorunde durur.
function GorevleriGizle {
  try {
    $vbs = Join-Path $KOK "gizli-gorev.vbs"
    $icerik = @'
Dim s, i, a
s = ""
For i = 1 To WScript.Arguments.Count - 1
  a = WScript.Arguments(i)
  If a = "" Or InStr(a, " ") > 0 Then a = """" & a & """"
  s = s & " " & a
Next
WScript.Quit CreateObject("WScript.Shell").Run("""" & WScript.Arguments(0) & """" & s, 0, True)
'@
    foreach ($t in @(Get-ScheduledTask -ErrorAction Stop | Where-Object { $_.TaskPath -notlike '\Microsoft\*' })) {
      try {
        $e = @($t.Actions); if ($e.Count -ne 1 -or "$($e[0].Execute)" -notmatch '(^|\\)(powershell|pwsh)(\.exe)?"?$') { continue }
        $arg = "$($e[0].Arguments)"; if ($arg -notmatch [regex]::Escape($KOK) -and "$($e[0].WorkingDirectory)".TrimEnd('\') -ne $KOK) { continue }
        if ($arg -match '-(c|command|e|enc|encodedcommand)\s' -or "$($t.Principal.LogonType)" -notmatch 'Interactive|Group') { continue }   # tirnakli komut satirina ve zaten gorunmeyen gorevlere dokunma
        if ($arg -match 'gozcu\.ps1' -and (Test-Path (Join-Path $KOK "baslat.vbs"))) { $yeni = "`"$KOK\baslat.vbs`"" }                # gozcu: beklemeden baslatir, guncelleme sonrasi yeniden acilabilsin
        else { if (-not (Test-Path $vbs)) { Set-Content -Path $vbs -Value $icerik -Encoding ASCII }; $yeni = "`"$vbs`" `"$("$($e[0].Execute)".Trim('"'))`" $arg" }
        $yd = Join-Path $KOK "gorev-yedek"; New-Item -ItemType Directory -Force -Path $yd | Out-Null
        $yf = Join-Path $yd (($t.TaskName -replace '[^\w\- ]', '_') + ".xml")
        if (-not (Test-Path $yf)) { Export-ScheduledTask -TaskName $t.TaskName -TaskPath $t.TaskPath -ErrorAction Stop | Set-Content -Path $yf -Encoding Unicode }
        $p = @{ Execute = (Join-Path $env:WINDIR "System32\wscript.exe"); Argument = $yeni }; if ($e[0].WorkingDirectory) { $p.WorkingDirectory = $e[0].WorkingDirectory }
        Set-ScheduledTask -TaskName $t.TaskName -TaskPath $t.TaskPath -Action (New-ScheduledTaskAction @p) -ErrorAction Stop | Out-Null
        Log ("Gorev gizli baslatmaya cevrildi: " + $t.TaskName)
      } catch { Log ("Gorev cevrilemedi: " + $t.TaskName + ": " + $_.Exception.Message) }
    }
  } catch { }
}
Log "Gözcü başladı"
GorevleriGizle
$deneme = @{}
$depoSon = [datetime]::MinValue; $depoAd = ""; $depoN = 0
$tur = 0
while ($true) {
  # 60 sn'lik ana döngü; arada 15 sn'de bir sepet isteklerine bak
  for ($k = 0; $k -lt 4; $k++) { SepetDonguBak; EksikDonguBak; RxAlimBak; Start-Sleep 15 }
  RxKartBak
  OtoGuncelle
  YedekBak
  AksamBak
  # Depolar (Rx'e dokunmaz): depo kaydı (depo.dat) VEYA eklenti-aktif işareti (depo-aktif.txt) varsa GÜNDE 2 KEZ fiyat/MF çek: 08:30 ve 13:30 (bilgisayar kapalıysa açılınca). Başarılıysa toplayıcı işaret dosyası bırakır; olmazsa 30 dk arayla en çok 3 deneme
  $ds = (Get-Date).TimeOfDay.TotalHours; $dilim = if ($ds -ge 13.5) { "OS" } elseif ($ds -ge 8.5) { "SA" } else { "" }
  $dAd = (Get-Date).ToString("yyyy-MM-dd") + "-" + $dilim; if ($dAd -ne $depoAd) { $depoAd = $dAd; $depoN = 0; $depoSon = [datetime]::MinValue }
  if (((Test-Path (Join-Path $KOK "depo.dat")) -or (Test-Path (Join-Path $KOK "depo-aktif.txt"))) -and $dilim -and $ds -lt 21 -and $depoN -lt 3 -and ((Get-Date) - $depoSon).TotalMinutes -ge 30 -and -not (Test-Path (Join-Path $KOK "depo-cekim-$dAd.txt"))) {
    $depoSon = Get-Date; $depoN++
    $null = (New-Object -ComObject WScript.Shell).Run("powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$KOK\toplayici.ps1`" -Asama depo", 0, $false)   # gercekten gizli: pencere parlamasin
  }
  $bugun = (Get-Date).ToString("yyyy-MM-dd")
  $isaret = Join-Path $KOK "tamam-$bugun.txt"
  if (Test-Path $isaret) { continue }
  if (-not (Get-Process -Name "RxMediaPharmaEYS" -ErrorAction SilentlyContinue)) { continue }
  if (-not [GZ]::Var($RX_ANA)) { continue }                 # henüz giriş yapılmamış
  if (-not $deneme.ContainsKey($bugun)) { $deneme[$bugun] = @{ n = 0; son = [datetime]::MinValue } }
  $d = $deneme[$bugun]
  if ($d.n -ge 6 -or ((Get-Date) - $d.son).TotalMinutes -lt 10) { continue }   # günde 6 deneme, 10 dk arayla
  if ($d.n -eq 0) { Log "Rx'e giriş görüldü, 45 sn sonra başlanacak"; Start-Sleep 45 }
  $d.n++; $d.son = Get-Date
  $kod = (New-Object -ComObject WScript.Shell).Run("powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$KOK\toplayici.ps1`" -Asama gunluk", 0, $true)   # gizli + bitince don (pencere parlamasin)
  Log "Toplayıcı bitti, çıkış kodu $kod (deneme $($d.n))"
  if ($kod -eq 0) { Set-Content -Path $isaret -Value (Get-Date) }
}
