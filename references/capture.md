# 导出四季骑行短片

从 Skill 根目录运行下列命令。拍片工具需要 Node.js 18.11 或更新版本、可供 Node 加载的 Playwright 和一个支持 WebGL 2 的 Chromium 浏览器。使用已有 Chromium 时，在录帧命令后加 `--browser "浏览器可执行文件的路径"`。只有软件渲染可用时加 `--software`。编码环节使用 FFmpeg。

如需单独准备录制环境，可在自己的 Node.js 工作目录运行 `npm install --save-dev playwright` 和 `npx playwright install chromium`，再从该目录用 Skill 脚本的完整路径执行。脚本会从当前工作目录和自身目录查找 Playwright。

先录一秒验证骑手、机位与原生分辨率。每次指定一个新的输出目录，以免混入上次录制的帧。

```sh
node scripts/capture.cjs --out preview-frames --width 960 --height 540 --fps 30 --seconds 1
```

完整分镜长 52 秒。相机从骑手侧面逐渐转向右岸，再拉远广角展示山峰与城堡。8.3 秒转夏季，21.8 秒转秋季落日，32.5 秒入冬，38.2 秒起雾，43.6 秒入夜。更换分镜时，调整脚本中的 `cameraKeys` 和 `chapters`。录制已经定制的场景时，用 `--scene 路径/index.html` 指向那份场景。

```sh
node scripts/capture.cjs --out ride-frames --width 3840 --height 2160 --fps 30
```

脚本用 `?capture=1` 打开页面，每次设置镜头后用 `advanceTime` 推进模拟并读取画布。输出 1,560 张按序号命名的 JPEG，保留原生 4K 尺寸和干净的游戏画面。每个应用按钮都是 DOM 元素，保存在画布之外。按 60 帧交付时，录帧和编码都使用 60 fps，对应 3,120 帧。需要片名或季节字牌时，可在剪辑软件中添加独立的文字轨。

编码示例使用 x264，将浏览器输出的全范围 JPEG 转为 BT.709 并保留正确的色彩标签。设备的 FFmpeg 支持 NVIDIA NVENC 时，可以把 `-c:v libx264 -crf 18 -preset medium` 换成 `-c:v h264_nvenc -preset p5 -rc vbr -cq 18 -b:v 60M`。保持 `-framerate` 和录帧参数一致。

```sh
ffmpeg -n -framerate 30 -start_number 0 -i ride-frames/ride-%05d.jpg -vf "scale=in_range=full:out_range=full,format=yuv420p,colorspace=ispace=bt470bg:iprimaries=bt709:itrc=srgb:irange=pc:all=bt709:range=tv:format=yuv420p,setsar=1" -an -c:v libx264 -crf 18 -preset medium -pix_fmt yuv420p -color_range tv -colorspace bt709 -color_trc bt709 -color_primaries bt709 -movflags +faststart ride.mp4
ffprobe -v error -select_streams v:0 -count_frames -show_entries stream=codec_name,width,height,avg_frame_rate,nb_read_frames,duration -of json ride.mp4
```

核对解码帧数、帧率和时长，再检查片头骑手、右岸转镜、进入冬季和最后的夜景。导出目录的帧数应与录制终端最后一行一致。中断留下的部分帧可用于诊断，重新录制时另选目录。
