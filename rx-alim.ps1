# =====================================================================
#  RX-ALIM  (SADECE-OKUMA)  Son ~25 gunun alislarini (eys_view_alis_ozet)
#  barkod bazinda son alis tarihi + depo olarak Supabase ayar.alim_son'a yazar.
#  Web: bir siparis ilaci, siparis tarihinde/sonrasinda alinmissa -> "GELDI".
#  DUZ JSON (PII yok: sadece barkod + tarih + depo adi). MEDULA'ya dokunmaz.
# =====================================================================
$ErrorActionPreference="Stop"
[Console]::OutputEncoding=[Text.Encoding]::UTF8; $env:PGCLIENTENCODING='UTF8'
$KOK="C:\EczaneStok"
$SB_URL="https://crgfvsfncazexynzhwmo.supabase.co"
$SB_KEY="sb_publishable_WqWzwvumk9pMhBoV6LeMMA_tEgvzbPw"
$GIRIS=Join-Path $KOK "giris.dat"
$PSQL="C:\Program Files (x86)\GEMAS\RxMediaPharma EYS\pgsql\bin\psql.exe"
$RXHOST="127.0.0.1";$RXPORT="5432";$RXDB="EYS_DB";$RXUSER="rx_oku";$RXPASS=""
try{ $m=(Select-String -Path (Join-Path $KOK "rx-hasta.ps1") -Pattern '\$RXPASS\s*=\s*"([^"]+)"').Matches; if($m -and $m.Count){ $RXPASS=$m[0].Groups[1].Value } }catch{}

function Bos($s){ if($null -eq $s){""}else{([string]$s).Trim()} }
$script:JETON=$null
function BulutGiris {
  if(-not (Test-Path $GIRIS)){ throw "Giris yok: $GIRIS" }
  $s=Get-Content $GIRIS -Encoding UTF8; $ep=$s[0].Trim(); $sf=$s[1].Trim()|ConvertTo-SecureString
  $pw=[Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sf))
  $r=Invoke-RestMethod -Method Post -Uri "$SB_URL/auth/v1/token?grant_type=password" -Headers @{apikey=$SB_KEY} -ContentType "application/json; charset=utf-8" -Body ([Text.Encoding]::UTF8.GetBytes((@{email=$ep;password=$pw}|ConvertTo-Json -Compress)))
  $script:JETON=$r.access_token
}
function AyarYaz([string]$anahtar,[string]$deger){
  $body=@([ordered]@{anahtar=$anahtar;deger=$deger;guncelleme=(Get-Date).ToString("o")})|ConvertTo-Json -Compress
  Invoke-RestMethod -Method Post -Uri "$SB_URL/rest/v1/ayar?on_conflict=anahtar" -Headers @{apikey=$SB_KEY;Authorization="Bearer $script:JETON";Prefer="resolution=merge-duplicates,return=minimal"} -ContentType "application/json; charset=utf-8" -Body ([Text.Encoding]::UTF8.GetBytes($body)) -TimeoutSec 120 | Out-Null
}
function PsqlCsv([string]$sql,[string[]]$basliklar){
  $env:PGPASSWORD=$RXPASS
  $csv = & $PSQL -h $RXHOST -p $RXPORT -U $RXUSER -d $RXDB -w -v ON_ERROR_STOP=1 -c $sql
  if($LASTEXITCODE -ne 0){ throw "psql hata ($LASTEXITCODE)" }
  if(-not $csv){ return @() }
  @(ConvertFrom-Csv -InputObject $csv -Header $basliklar)
}

$sql = @"
copy (
  select urun_barkod, to_char(max(fatura_tarih),'YYYY-MM-DD'), max(depoadi),
         sum(case when fatura_tarih::date = songun::date then 1 else 0 end)
  from (
    select urun_barkod, fatura_tarih, depoadi, max(fatura_tarih) over (partition by urun_barkod) as songun
    from eys_view_alis_ozet
    where fatura_tarih >= current_date - interval '25 days' and coalesce(urun_barkod,'')<>''
  ) x
  group by urun_barkod
  order by urun_barkod
) to stdout with (format csv)
"@
$sqlSade = @"
copy (
  select urun_barkod, to_char(max(fatura_tarih),'YYYY-MM-DD'), max(depoadi), 1
  from eys_view_alis_ozet
  where fatura_tarih >= current_date - interval '25 days' and coalesce(urun_barkod,'')<>''
  group by urun_barkod
  order by urun_barkod
) to stdout with (format csv)
"@
try { $rows = PsqlCsv $sql @('bar','t','depo','n') } catch { $rows = PsqlCsv $sqlSade @('bar','t','depo','n') }   # sayimli sorgu calismazsa sade olani
# Onceki hal (yalniz bu bilgisayarda): b = barkod -> son alis gunu (t), o gunku kayit sayisi (n), bu alisin ilk goruldugu an (s)
# Boylece ayni gun siparisten ONCE alinan ilac "geldi" sayilmaz ve liste degismedikce buluta yazilmaz.
$DURUM=Join-Path $KOK "alim-durum.json"
$eski=@{}; $ilk=$true; $imza=""; $logSon=""
try { if(Test-Path $DURUM){ $j=Get-Content $DURUM -Raw -Encoding UTF8 | ConvertFrom-Json; if($j -and $j.b){ foreach($q in $j.b.PSObject.Properties){ $eski[$q.Name]=$q.Value }; $ilk=$false; $imza=Bos $j.imza; $logSon=Bos $j.log } } } catch { $eski=@{}; $ilk=$true; $imza=""; $logSon="" }
if(@($rows).Count -eq 0 -and $eski.Count -gt 0){ Write-Host "ALIM bos geldi, eldeki liste korundu"; exit 0 }
$simdi=(Get-Date).ToString("o")
$ilac = [ordered]@{}; $yeniB=[ordered]@{}
foreach($r in $rows){ $b=Bos $r.bar; if($b -eq ""){ continue }
  $t=Bos $r.t; $n=0; [void][int]::TryParse((Bos $r.n),[ref]$n); $s=""; $e=$eski[$b]
  if($e){ $s=Bos $e.s; if(([string]::CompareOrdinal($t,(Bos $e.t)) -gt 0) -or ($t -eq (Bos $e.t) -and $n -gt [int]$e.n)){ $s=$simdi } } elseif(-not $ilk){ $s=$simdi }
  $o=[ordered]@{ t=$t; d=(Bos $r.depo) }; if($s -ne ""){ $o.s=$s }
  $ilac[$b]=$o; $yeniB[$b]=[ordered]@{ t=$t; n=$n; s=$s } }
$govde=$ilac | ConvertTo-Json -Depth 5 -Compress; if($ilac.Count -eq 0){ $govde="{}" }
$sha=[Security.Cryptography.SHA256]::Create(); $yeniImza=[BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($govde))) -replace "-",""
function DurumYaz([string]$im,[string]$lg){ $gec="$DURUM.yeni"; [IO.File]::WriteAllText($gec,([ordered]@{ imza=$im; log=$lg; b=$yeniB } | ConvertTo-Json -Depth 5 -Compress),(New-Object Text.UTF8Encoding($false))); Move-Item -LiteralPath $gec -Destination $DURUM -Force }
DurumYaz $imza $logSon
$degisti=($yeniImza -ne $imza); $saat=(Get-Date).ToString("yyyy-MM-dd HH")
if(-not $degisti -and $logSon -eq $saat){ Write-Host "ALIM ayni, yazilmadi"; exit 0 }
$paket = '{"zaman":"' + $simdi + '","ilac":' + $govde + '}'

BulutGiris
if($degisti){ AyarYaz "alim_son" $paket }
AyarYaz "alim_log" ("barkod=" + $ilac.Count + " zaman=" + (Get-Date -Format "HH:mm:ss"))
DurumYaz $yeniImza $saat
Write-Host ("ALIM yazildi: " + $ilac.Count + " barkod" + $(if($degisti){""}else{" (liste ayni)"}))
