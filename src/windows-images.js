import {execFile} from 'node:child_process';
import {join} from 'node:path';
import {inspectImage, maxPhotoBytes, maxPhotoPixels, previewPng} from './images.js';

const clipboardScript = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$clipboard = [Windows.Forms.Clipboard]::GetDataObject()
if ($null -eq $clipboard) { return }
$png = $clipboard.GetData('PNG', $false)
if ($png -is [IO.MemoryStream]) { $png = $png.ToArray() }
if ($png -isnot [byte[]]) {
  $image = [Windows.Forms.Clipboard]::GetImage()
  if ($null -ne $image) {
    $stream = New-Object IO.MemoryStream
    try {
      if ([long]$image.Width * $image.Height -gt ${maxPhotoPixels}) { [Console]::Write('large'); return }
      $image.Save($stream, [Drawing.Imaging.ImageFormat]::Png)
      $png = $stream.ToArray()
    } finally {
      $stream.Dispose()
      $image.Dispose()
    }
  }
}
if ($png -is [byte[]]) {
  if ($png.Length -gt ${maxPhotoBytes}) { [Console]::Write('large'); return }
  [Console]::Write('image:' + [Convert]::ToBase64String($png))
} elseif ($clipboard.GetDataPresent([Windows.Forms.DataFormats]::UnicodeText)) {
  $text = [string]$clipboard.GetData([Windows.Forms.DataFormats]::UnicodeText)
  if ($text.Length -gt 4096) { $text = $text.Substring(0, 4096) }
  [Console]::Write('text:' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($text)))
}
`;

const viewerScript = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationFramework
$bytes = [Convert]::FromBase64String([Console]::In.ReadToEnd())
$stream = New-Object IO.MemoryStream(,$bytes)
try {
  $bitmap = New-Object Windows.Media.Imaging.BitmapImage
  $bitmap.BeginInit()
  $bitmap.CacheOption = 'OnLoad'
  $bitmap.StreamSource = $stream
  $bitmap.EndInit()
} finally { $stream.Dispose() }
$image = New-Object Windows.Controls.Image
$image.Source = $bitmap
$image.Stretch = 'Uniform'
[Windows.Media.RenderOptions]::SetBitmapScalingMode($image, 'HighQuality')
$scroll = New-Object Windows.Controls.ScrollViewer
$application = New-Object Windows.Application
$window = New-Object Windows.Window
$window.Title = 'Termigram  |  ' + $bitmap.PixelWidth + ' x ' + $bitmap.PixelHeight + '  |  1: 100%   F: Fit'
$window.Background = '#171c26'
$window.Width = [Math]::Min(1080, [Windows.SystemParameters]::WorkArea.Width)
$window.Height = [Math]::Min(800, [Windows.SystemParameters]::WorkArea.Height)
$window.WindowStartupLocation = 'CenterScreen'
$window.Content = $image
$window.Add_PreviewKeyDown({
  param($sender, $event)
  if ($event.Key -eq 'Escape') { $window.Tag = 'exit'; $window.Close(); return }
  if ($event.Key -eq 'Back') { $window.Close(); return }
  if ($event.Key -in @('D1', 'NumPad1') -and $window.Content -eq $image) {
    $window.Content = $null
    $scale = [Windows.Media.VisualTreeHelper]::GetDpi($window)
    $image.Width = $bitmap.PixelWidth / $scale.DpiScaleX
    $image.Height = $bitmap.PixelHeight / $scale.DpiScaleY
    $scroll.HorizontalScrollBarVisibility = 'Auto'
    $scroll.VerticalScrollBarVisibility = 'Auto'
    $scroll.Content = $image
    $window.Content = $scroll
  }
  if ($event.Key -eq 'F' -and $window.Content -eq $scroll) {
    $scroll.Content = $null
    $image.Width = [double]::NaN
    $image.Height = [double]::NaN
    $window.Content = $image
  }
})
[void]$application.Run($window)
if ($window.Tag -eq 'exit') { 'exit' }
`;

function windowsImageHelper(script, {data, timeout, signal, errorMessage}) {
  if (process.platform !== 'win32') throw new Error('Questa funzione richiede Windows.');
  const powershell = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const code = Buffer.from(script, 'utf16le').toString('base64');
  return new Promise((resolve, reject) => {
    const child = execFile(powershell, ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand', code], {
      windowsHide: true, timeout, signal, maxBuffer: Math.ceil(maxPhotoBytes * 4 / 3) + 1024,
    }, (error, stdout) => error ? reject(new Error(errorMessage)) : resolve(stdout));
    child.stdin.on('error', () => reject(new Error(errorMessage)));
    child.stdin.end(data?.toString('base64'));
  });
}

export async function readWindowsClipboard() {
  const result = await windowsImageHelper(clipboardScript, {timeout: 7000, errorMessage: 'Non riesco a leggere gli appunti di Windows. Riprova.'});
  if (result === 'large') throw new Error('Screenshot oltre il limite di 10 MB o 24 megapixel.');
  if (result.startsWith('text:')) return {text: Buffer.from(result.slice(5), 'base64').toString('utf8')};
  if (!result.startsWith('image:')) return {};
  const data = Buffer.from(result.slice(6), 'base64');
  const {width, height, format} = await inspectImage(data);
  if (format !== 'png') throw new Error('Windows non ha restituito uno screenshot PNG valido.');
  return {image: {data, width, height}};
}

export async function showWindowsImage(input, {signal} = {}) {
  const data = await previewPng(input);
  signal?.throwIfAborted();
  const result = await windowsImageHelper(viewerScript, {data, signal, errorMessage: 'Non riesco ad aprire il visualizzatore di Windows.'});
  return result.trim() === 'exit';
}
