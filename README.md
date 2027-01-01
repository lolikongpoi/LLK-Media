# LLK Media · v1.5.0

Windows 本地番剧管理器。用海报墙浏览本地视频，按季选集，点击后交给 PotPlayer 等本机播放器。只监听本机 `127.0.0.1:17894`，可独立使用。

## 快速开始

1. 从 [Releases](https://github.com/lolikongpoi/LLK-Media/releases) 下载对应版本的 Windows x64 ZIP，解压到有写入权限的独立文件夹。
2. 保留 `_internal` 目录，运行 `LLK Media.exe`。首次使用时在设置中选择播放器和媒体文件夹。播放器需另行安装。
3. 推荐使用 `动画/作品名 (年份)/Season 1/作品名 S01E01.mkv`。也可在作品目录放入 `poster.jpg` 和 `fanart.jpg`。
4. 已看进度由用户标记。关闭窗口后后台继续运行，如需完全退出，请在设置中选择「退出服务」。


背景截图使用可选的 FFmpeg。将自行安装的 `ffmpeg.exe` 放入系统 PATH 或程序旁的 `tools` 目录。未配置时仍可使用本地海报与背景图。

## 版本记录

- [v1.5.0](https://github.com/lolikongpoi/LLK-Media/releases/tag/v1.5.0) · 智能系列、首播季度与时间排序、资源管理器定位
- [v1.4.0](https://github.com/lolikongpoi/LLK-Media/releases/tag/v1.4.0) · 系列合集与长列表性能优化
- [v1.3.0](https://github.com/lolikongpoi/LLK-Media/releases/tag/v1.3.0) · 匹配中心与附加内容归类
- [v1.2.0](https://github.com/lolikongpoi/LLK-Media/releases/tag/v1.2.0) · 多源评分与个人分季评价
- [v1.1.0](https://github.com/lolikongpoi/LLK-Media/releases/tag/v1.1.0) · Bangumi 元数据、海报与背景图
- [v1.0.0](https://github.com/lolikongpoi/LLK-Media/releases/tag/v1.0.0) · 本地媒体库与 PotPlayer 播放

## 浏览和管理番剧

### 首播季度与时间排序

在媒体库、收藏或搜索结果中选择首播年份和季度。季度由 Bangumi 首播日期决定，冬季为 1–3 月，春季为 4–6 月，夏季为 7–9 月，秋季为 10–12 月。选择「首播时间 · 新到旧」或「首播时间 · 旧到新」即可按日期浏览。缺少完整日期的分季排在末尾，不参与指定年份或季度的筛选。

按首播时间筛选或排序会展开各季。点击海报直达对应分季，点击「合并系列」恢复默认视图。合集详情也能按首播日期排列，切换到「合集顺序」即可恢复原有次序。

### 智能系列

打开「系列合集」查看关联资料进度和归组依据。扫描、自动刮削及手动匹配后，程序会结合 Bangumi 前传、续集、番外等关系与中日文标题分析分季。支持「第二季」「第2期」「S02」「2nd Season」「Season 2」等写法。角色客串不参与归组。不同版本或仅共享世界观等情况会列为建议，已有不同合集不会自动合并。

可手动创建合集，编辑分类、名称和顺序。已有手动排序的合集只在末尾追加新成员。移出成员或解散合集后，相关成员不再自动加入，可手动添加或「重置忽略记录」。归组不会移动视频或改写观看进度。自动归组可暂停，暂停时「重新分析」按本地资料单次执行。关闭自动刮削后不再自动联网补查关联信息。

### 在资源管理器中打开

分季详情可打开首个视频所在目录。单集旁的文件夹图标会在 Windows 资源管理器中选中该视频。两个操作都不会启动播放器或写入播放记录。

## 数据与隐私

本地索引、观看记录和图片缓存保存在程序旁的 `local/`。从源码运行时目录为 `source/local/`。升级前退出服务并备份整个数据目录。各版本共用端口，请勿同时启动。旧版本建议使用独立空目录，切勿用旧版覆盖新版数据库。

默认开启联网刮削，可在设置中关闭。程序会向 Bangumi 发送检索词、条目与图片请求。智能系列按动画条目 ID 查询关联信息，结果在本地缓存约 30 天。多源评分会访问 AniList、MyAnimeList 和手动关联的豆瓣页面。外站缺分、网络限制或页面改版均可能影响结果。英文和罗马音匹配也可查询 AniList。 视频、个人评分和观看记录仅在本机使用。可选的旧播放页导入从本机 17892 端口读取封面。请勿公开个人数据库、缓存和包含个人信息的截图。

## 从源码运行

使用带 Tk 的 Python 3.11，在仓库根目录执行以下 PowerShell 命令。

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe source\main.py
```

在 Windows 上执行 `python -B source/test_series.py` 可运行离线回归测试，不需要连接外站或加载个人媒体库。

运行 `./build.ps1` 可以用 PyInstaller 创建 Windows 目录版，输出在 `dist/LLK Media/`。构建不附带个人媒体库、播放器或 FFmpeg。

## 署名与许可

人类署名为 **LLK INDUSTRY committee**。本项目使用 OpenAI Codex 辅助编写代码、设计界面、测试与整理文档。版本历史由本地快照整理，提交日期为整理时间。

项目原创代码按 [MIT 协议](LICENSE) 发布。第三方软件、在线资料、海报及各平台标识的权利归原权利人所有。本项目与 PotPlayer 或上述平台无官方隶属关系。
