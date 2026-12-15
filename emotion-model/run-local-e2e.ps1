$ErrorActionPreference = 'Stop'
docker info --format '{{.ServerVersion}}'
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$serviceDir = Join-Path $repo 'emotion-model'
$logs = Join-Path $serviceDir 'runs/local-e2e'
New-Item -ItemType Directory -Force $logs | Out-Null
$env:MYLOG_EMOTION_MODEL_DIR = Join-Path $serviceDir 'runs/xlmr-v2/onnx'
$env:MYLOG_EMOTION_CLASSIFIER_TOKEN = [guid]::NewGuid().ToString('N')
$env:MYLOG_EMOTION_ALLOW_UNAPPROVED = 'true'
$env:MYLOG_EMOTION_LOCAL_E2E = 'true'
$env:MYLOG_EMOTION_LOCAL_WEB_E2E = 'true'
$env:MYLOG_EMOTION_CLASSIFIER_URL = 'http://127.0.0.1:18092/classify'
$env:MYLOG_EMOTION_CLASSIFIER_TIMEOUT_MS = '10000'
$proc = Start-Process -FilePath (Join-Path $serviceDir '.venv-train/Scripts/python.exe') -ArgumentList '-m','uvicorn','serve:app','--host','127.0.0.1','--port','18092','--no-access-log' -WorkingDirectory $serviceDir -RedirectStandardOutput (Join-Path $logs 'service.stdout.log') -RedirectStandardError (Join-Path $logs 'service.stderr.log') -WindowStyle Hidden -PassThru
try {
    $ready = $false
    for ($i=0; $i -lt 30; $i++) {
        if ($proc.HasExited) { break }
        try {
            $requestBody = @{text="I got the job! I was so happy I couldn't stop smiling all afternoon."} | ConvertTo-Json -Compress
            $reply = Invoke-RestMethod -Uri $env:MYLOG_EMOTION_CLASSIFIER_URL -Method Post -Headers @{Authorization=("Bearer " + $env:MYLOG_EMOTION_CLASSIFIER_TOKEN)} -ContentType 'application/json' -Body $requestBody -TimeoutSec 3
            if ($reply.version -eq 'xlmr-v2-int8') { $ready = $true; break }
        } catch { Start-Sleep -Seconds 1 }
    }
    if (!$ready) { Get-Content (Join-Path $logs 'service.stderr.log') -Tail 20; throw 'Local model service did not start' }
    Write-Output ("ONNX ready: " + $reply.version + " / " + ($reply.emotions.code -join ','))
    $isolatedConfig = Join-Path $logs 'config'
    New-Item -ItemType Directory -Force $isolatedConfig | Out-Null
    $resources = Join-Path $repo 'backend/src/main/resources'
    @((Get-Content (Join-Path $resources 'application.yml') -Encoding utf8) | Where-Object { $_ -notmatch '^  config:$|^    import: optional:file:\.env' }) | Set-Content -Encoding utf8 (Join-Path $isolatedConfig 'application.yml')
    Copy-Item -LiteralPath (Join-Path $resources 'application-test.yml') -Destination $isolatedConfig
    $env:SPRING_CONFIG_LOCATION = ([Uri]((Resolve-Path $isolatedConfig).Path + '\')).AbsoluteUri
    Set-Location (Join-Path $repo 'backend')
    .\mvnw.cmd '-Dtest=AiPipelineIntegrationTest#syntheticJournalThroughLocalOnnxService' test
    $testCode = $LASTEXITCODE
} finally {
    if (!$proc.HasExited) { Stop-Process -Id $proc.Id }
}
exit $testCode
