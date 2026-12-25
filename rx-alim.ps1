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

# NE ALALIM: son 90 gunun receteli kutulari, SGK / diger diye (barkod + sayi; hasta bilgisi YOK). Gunde bir; hata olursa alis takibini etkilemez, 1 saat sonra denenir.
function SgkGunluk {
  $is=Join-Path $KOK "sgk-gun.txt"; $dn=Join-Path $KOK "sgk-deneme.txt"; $bugun=Get-Date -Format "yyyy-MM-dd"
  if((Test-Path $is) -and (Bos (Get-Content $is -TotalCount 1)) -eq $bugun){ return }
  if((Test-Path $dn) -and ((Get-Date)-(Get-Item $dn).LastWriteTime).TotalMinutes -lt 60){ return }
  Set-Content $dn $bugun; $env:PGOPTIONS="-c statement_timeout=20000"
  try {
    $q = @"
copy (
  select m.urun_barkod,
         sum(case when coalesce(trim(s.medula_fatura_tipi::text),'')<>'' then fk.yazilan_adet else 0 end),
         sum(case when coalesce(trim(s.medula_fatura_tipi::text),'')<>'' then 0 else fk.yazilan_adet end)
  from eys_tbl_satis_recete s
  join eys_tbl_satis_fatura_kalem fk on fk.satis_fatura_id = s.fatura_id
  join eys_tbl_mustahzar_temel m on m.urun_id = fk.urun_id
  where s.islem_tarihi >= current_date - interval '90 days' and coalesce(m.urun_barkod,'')<>''
  group by m.urun_barkod
  having sum(fk.yazilan_adet) >= 2
  order by m.urun_barkod
) to stdout with (format csv)
"@
    $l=@(PsqlCsv $q @('bar','sgk','dig')); if(-not $l.Count){ return }
    $kol=@(); try { $kol=@(PsqlCsv "copy (select attname from pg_attribute where attrelid='eys_tbl_satis_recete'::regclass and attnum>0 and not attisdropped order by attnum) to stdout with (format csv)" @('ad') | ForEach-Object { Bos $_.ad }) } catch {}
    $s=[ordered]@{}; $iv=[Globalization.CultureInfo]::InvariantCulture
    foreach($r in $l){ $a=0.0; $b2=0.0; [void][double]::TryParse((Bos $r.sgk),[Globalization.NumberStyles]::Float,$iv,[ref]$a); [void][double]::TryParse((Bos $r.dig),[Globalization.NumberStyles]::Float,$iv,[ref]$b2); $s[(Bos $r.bar)]=@([int]$a,[int]$b2) }
    if(-not $script:JETON){ BulutGiris }
    AyarYaz "oneri_sgk" ([ordered]@{ zaman=(Get-Date).ToString("o"); s=$s; kol=$kol } | ConvertTo-Json -Depth 4 -Compress)   # kol: yalniz sutun ADLARI (sigorta ayrimi icin)
    Set-Content $is $bugun
    Write-Host ("SGK yazildi: " + $s.Count + " barkod")
  } finally { $env:PGOPTIONS="" }
}
try { SgkGunluk } catch { Write-Host ("SGK HATA: " + $_.Exception.Message) }
# Kutu sayisi hangi sutunda: gorunumun sutun adlarina bakilir, tahmin edilmez (yalniz bilinen adlar)
$sutunlar=@(); $mk=""; $mfk=""
try { $sutunlar=@(PsqlCsv "copy (select attname from pg_attribute where attrelid='eys_view_alis_ozet'::regclass and attnum>0 and not attisdropped order by attnum) to stdout with (format csv)" @('ad') | ForEach-Object { Bos $_.ad }) } catch {}
foreach($c in 'miktar','adet','miktari','adedi','urun_miktar','urun_adet','alis_miktar','alis_adet','toplam_miktar','toplam_adet','fatura_miktar','kalem_miktar'){ if($sutunlar -contains $c){ $mk=$c; break } }
foreach($c in 'mf','mf_miktar','mf_adet','mf_miktari','mal_fazlasi','malfazlasi'){ if($sutunlar -contains $c){ $mfk=$c; break } }
$top=$(if($mk){ "sum(coalesce($mk,0)" + $(if($mfk){ "+coalesce($mfk,0)" }else{ "" }) + ")" }else{ "null" })
$sql = @"
copy (
  select urun_barkod, to_char(fatura_tarih,'YYYY-MM-DD'), max(depoadi), count(*), $top
  from eys_view_alis_ozet
  where fatura_tarih >= current_date - interval '25 days' and coalesce(urun_barkod,'')<>''
  group by urun_barkod, to_char(fatura_tarih,'YYYY-MM-DD')
  order by 1, 2
) to stdout with (format csv)
"@
$sqlSade = @"
copy (
  select urun_barkod, to_char(max(fatura_tarih),'YYYY-MM-DD'), max(depoadi), 1, null
  from eys_view_alis_ozet
  where fatura_tarih >= current_date - interval '25 days' and coalesce(urun_barkod,'')<>''
  group by urun_barkod
  order by urun_barkod
) to stdout with (format csv)
"@
$bas=@('bar','t','depo','n','q')
try { $rows = PsqlCsv $sql $bas } catch { $mk=""; $rows = PsqlCsv $sqlSade $bas }   # sayimli sorgu calismazsa sade olani
# Onceki hal (yalniz bu bilgisayarda): b = barkod -> son alis gunu (t), o gunku kayit sayisi (n), bu alisin ilk goruldugu an (s), l = gelen kutular "gun*kutu*goruldugu an;..."
# Boylece ayni gun siparisten ONCE alinan ilac "geldi" sayilmaz ve liste degismedikce buluta yazilmaz.
$DURUM=Join-Path $KOK "alim-durum.json"
$eski=@{}; $ilk=$true; $imza=""; $logSon=""
try { if(Test-Path $DURUM){ $j=Get-Content $DURUM -Raw -Encoding UTF8 | ConvertFrom-Json; if($j -and $j.b){ foreach($q in $j.b.PSObject.Properties){ $eski[$q.Name]=$q.Value }; $ilk=$false; $imza=Bos $j.imza; $logSon=Bos $j.log } } } catch { $eski=@{}; $ilk=$true; $imza=""; $logSon="" }
if(@($rows).Count -eq 0 -and $eski.Count -gt 0){ Write-Host "ALIM bos geldi, eldeki liste korundu"; exit 0 }
$simdi=(Get-Date).ToString("o")
$ilac = [ordered]@{}; $yeniB=[ordered]@{}
$grup=[ordered]@{}
foreach($r in $rows){ $b=Bos $r.bar; if($b -eq ""){ continue }; if(-not $grup.Contains($b)){ $grup[$b]=New-Object Collections.ArrayList }; [void]$grup[$b].Add($r) }
$inv=[Globalization.CultureInfo]::InvariantCulture
foreach($b in @($grup.Keys)){
  $g=$grup[$b]; $r=$g[$g.Count-1]; $e=$eski[$b]   # gune gore sirali: sonuncu = son alis
  $t=Bos $r.t; $n=0; [void][int]::TryParse((Bos $r.n),[ref]$n); $s=""
  if($e){ $s=Bos $e.s; if(([string]::CompareOrdinal($t,(Bos $e.t)) -gt 0) -or ($t -eq (Bos $e.t) -and $n -gt [int]$e.n)){ $s=$simdi } } elseif(-not $ilk){ $s=$simdi }
  $l=New-Object Collections.ArrayList
  if($mk){ $el=Bos $e.l
    foreach($q in $g){ $gun=Bos $q.t; $yeniQ=0.0; [void][double]::TryParse((Bos $q.q),[Globalization.NumberStyles]::Float,$inv,[ref]$yeniQ)
      $par=New-Object Collections.ArrayList; $var=0.0
      foreach($p in ($el -split ";")){ $c=$p -split "\*"; if($c.Count -ge 2 -and $c[0] -eq $gun){ $kq=[double]::Parse($c[1],$inv); [void]$par.Add(@($gun,$kq,$(if($c.Count -gt 2){$c[2]}else{""}))); $var+=$kq } }
      if($yeniQ -gt $var){ $an2=$(if($el -ne "" -or (-not $e -and -not $ilk)){ $simdi } elseif($gun -eq $t){ $s } else { "" }); [void]$par.Add(@($gun,($yeniQ-$var),$an2)) }
      else { $faz=$var-$yeniQ; for($i=$par.Count-1; $i -ge 0 -and $faz -gt 0; $i--){ $d=[Math]::Min($faz,$par[$i][1]); $par[$i][1]-=$d; $faz-=$d } }   # fatura duzeltilmis/iade
      foreach($c in $par){ if($c[1] -gt 0){ [void]$l.Add($c[0]+"*"+$c[1].ToString($inv)+$(if($c[2]){"*"+$c[2]}else{""})) } } } }
  $ls=$l -join ";"
  $o=[ordered]@{ t=$t; d=(Bos $r.depo) }; if($s -ne ""){ $o.s=$s }; if($mk){ $o.l=$ls }
  $ilac[$b]=$o; $yeniB[$b]=[ordered]@{ t=$t; n=$n; s=$s; l=$ls } }
$govde=$ilac | ConvertTo-Json -Depth 5 -Compress; if($ilac.Count -eq 0){ $govde="{}" }
$sha=[Security.Cryptography.SHA256]::Create(); $yeniImza=[BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($govde))) -replace "-",""
function DurumYaz([string]$im,[string]$lg){ $gec="$DURUM.yeni"; [IO.File]::WriteAllText($gec,([ordered]@{ imza=$im; log=$lg; b=$yeniB } | ConvertTo-Json -Depth 5 -Compress),(New-Object Text.UTF8Encoding($false))); Move-Item -LiteralPath $gec -Destination $DURUM -Force }
DurumYaz $imza $logSon
$degisti=($yeniImza -ne $imza); $saat=(Get-Date).ToString("yyyy-MM-dd HH")
if(-not $degisti -and $logSon -eq $saat){ Write-Host "ALIM ayni, yazilmadi"; exit 0 }
$paket = '{"zaman":"' + $simdi + '","ilac":' + $govde + '}'

if(-not $script:JETON){ BulutGiris }
if($degisti){ AyarYaz "alim_son" $paket }
AyarYaz "alim_log" ("barkod=" + $ilac.Count + " zaman=" + (Get-Date -Format "HH:mm:ss") + " adet=" + $(if($mk){ $mk + $(if($mfk){"+"+$mfk}else{""}) }else{ "YOK sutunlar=" + ($sutunlar -join ",") }))
DurumYaz $yeniImza $saat
Write-Host ("ALIM yazildi: " + $ilac.Count + " barkod" + $(if($degisti){""}else{" (liste ayni)"}))
