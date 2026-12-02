# 云隘山路 · Cloud Pass Ride

一个可安装的 Codex Skill，也是一套可以直接打开的 Three.js 骑行场景。沿着山路巡航，切换春夏秋冬，把镜头转向右岸，可以看到湖边的垂钓者和出水的鱼。黄色滑翔机偶尔会掠过远处的城堡。

![使用内置骑手拍摄的云隘山路](preview.jpg)

## 试玩

下载并解压本仓库，用支持 WebGL 2 的浏览器打开 `assets/scene/index.html`。页面和 Three.js 随包提供，可离线运行。拖动环绕骑手，滚轮调整广角与跟拍距离；按 **L** 看右岸，**1–4** 切换天色，**5–8** 切换季节，**空格** 暂停。

## 安装到 Codex

在希望使用这个 Skill 的项目根目录运行下面的命令，然后重新打开项目会话。

```sh
git clone https://github.com/tenderkod156-a11y/cloud-pass-ride.git .agents/skills/cloud-pass-ride
```

可以这样对 Codex 说

> 用 $cloud-pass-ride 做一段秋天的山路骑行。先从侧面跟拍摩托，到湖边时把镜头慢慢拉远，最后切到城堡的夜景。

也可以从本仓库根目录用 Python 3.9 或更新版本运行 `python scripts/create_scene.py "../my-ride"`，生成一份独立的可编辑作品。若已经准备好带轮轴节点的骑手和摩托 GLB，可以传入 `--rider`。模型规格与各模块入口见 [SKILL.md](SKILL.md)。

## 导出视频

拍片脚本支持固定时间步进、原生 4K 和 30 或 60 fps。默认分镜长 52 秒，横跨四季、落日、山雾和夜景。环境准备、试拍和 MP4 编码命令见 [视频导出说明](references/capture.md)。

## 来源

骑行场景与程序化骑手为本项目制作，交互灵感来自 [Meng To 的 Cloud Pass](https://threeui.com/landing-pages/cloud-pass)。随附的 Three.js 及加载器保留了[上游许可声明](assets/scene/vendor/THREE-LICENSE.txt)。
