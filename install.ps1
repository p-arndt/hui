# Installs the latest hui release on Windows, for the current user and without admin rights:
#
#   irm https://raw.githubusercontent.com/p-arndt/hui/main/install.ps1 | iex
#
# A download through PowerShell carries no mark of the web, so SmartScreen doesn't stop the
# unsigned hui.exe the way it does for one downloaded in a browser. Run it again to
# reinstall; updates otherwise come through the app itself.
#
# Works in Windows PowerShell 5.1 as well as PowerShell 7. Keep this file ASCII: 5.1 reads
# a script without a BOM in the machine's own code page.

# In a script block of its own: under iex everything else would stay behind in the caller's
# session. For the same reason errors are thrown; `exit` would close their window.
& {
	$ErrorActionPreference = 'Stop'
	# The progress bar makes Invoke-WebRequest in 5.1 many times slower.
	$ProgressPreference = 'SilentlyContinue'
	# 5.1 may still default to TLS 1.0, which GitHub refuses.
	[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

	$repo = 'p-arndt/hui'

	if ($env:OS -ne 'Windows_NT') {
		throw 'install.ps1 is for Windows. On macOS and Linux use install.sh.'
	}
	# Windows on ARM passes too: Windows 11 runs the x86-64 build in its emulation.
	if (-not [Environment]::Is64BitOperatingSystem) {
		throw 'hui for Windows is built for 64-bit only.'
	}

	# The latest-release page redirects to .../tag/vX.Y.Z; reading that needs no API token
	# and has no API rate limit.
	$request = [Net.WebRequest]::Create("https://github.com/$repo/releases/latest")
	$request.Method = 'HEAD'
	$response = $request.GetResponse()
	$tag = $response.ResponseUri.Segments[-1]
	$response.Close()
	$version = $tag -replace '^v', ''
	$asset = "hui_${version}_windows_amd64.zip"
	$base = "https://github.com/$repo/releases/download/$tag"

	$tmp = Join-Path ([IO.Path]::GetTempPath()) "hui-install-$([Guid]::NewGuid())"
	New-Item -ItemType Directory $tmp | Out-Null
	try {
		Write-Host "Downloading hui $version"
		$zip = Join-Path $tmp $asset
		$sums = Join-Path $tmp 'checksums.txt'
		Invoke-WebRequest -UseBasicParsing "$base/$asset" -OutFile $zip
		Invoke-WebRequest -UseBasicParsing "$base/hui_${version}_checksums.txt" -OutFile $sums
		$hash = (Get-FileHash $zip -Algorithm SHA256).Hash
		if ((Get-Content $sums) -notcontains "$hash  $asset") {
			throw "Checksum mismatch for $asset; nothing installed."
		}
		Expand-Archive $zip (Join-Path $tmp 'unpacked')

		# Per user, so the updater can replace hui.exe without admin rights.
		$dir = Join-Path $env:LOCALAPPDATA 'Programs\hui'
		$exe = Join-Path $dir 'hui.exe'
		New-Item -ItemType Directory -Force $dir | Out-Null
		# Windows can't overwrite a running .exe but can rename it. The updater does the same,
		# and hui deletes hui.exe.old on its next start.
		$running = $false
		if (Test-Path $exe) {
			$running = @(Get-Process hui -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe }).Count -gt 0
			Move-Item -Force $exe "$exe.old"
		}
		try {
			Move-Item (Join-Path $tmp 'unpacked\hui.exe') $exe
		} catch {
			if (Test-Path "$exe.old") { Move-Item -Force "$exe.old" $exe }
			throw
		}
	} finally {
		Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
	}

	$link = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath('Programs')) 'hui.lnk'))
	$link.TargetPath = $exe
	$link.WorkingDirectory = $env:USERPROFILE
	$link.Description = 'SSH desktop client: shells, files and tunnels'
	$link.Save()

	# For `hui prod-web-1`. Read and written unexpanded through the registry, because
	# [Environment]::SetEnvironmentVariable would freeze entries like %USERPROFILE%\bin.
	$key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Environment')
	$path = [string]$key.GetValue('Path', '', 'DoNotExpandEnvironmentNames')
	$entries = @($path -split ';' | Where-Object { $_ })
	if (@($entries | ForEach-Object { [Environment]::ExpandEnvironmentVariables($_).TrimEnd('\') }) -notcontains $dir) {
		$key.SetValue('Path', (($entries + $dir) -join ';'), 'ExpandString')
		# Removing a variable that doesn't exist changes nothing but tells running programs
		# to read the environment again.
		[Environment]::SetEnvironmentVariable('HUI_INSTALL_REFRESH', $null, 'User')
	}
	$key.Close()
	if (@($env:Path -split ';' | ForEach-Object { $_.TrimEnd('\') }) -notcontains $dir) { $env:Path += ";$dir" }

	Write-Host "Installed hui $version to $exe"
	if ($running) {
		Write-Host 'hui is still running in its old version; quit it and start it again.'
	} else {
		Start-Process $exe
	}
}
