# 打开与维护回忆录

[返回首页](../README.md) · [写作约定](../AGENTS.md)

## 在 GitHub 阅读

从仓库首页点游戏或设计专题，正文、图片和跨条目链接都能直接读。文章之间使用 [GitHub 支持的相对链接](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-readmes#relative-links-and-image-paths-in-markdown-files)。私有仓库需要登录有权访问它的账号。

## 在本机打开

Windows 上使用 [Node.js](https://nodejs.org/) 22 或以上版本。双击根目录的 **打开回忆录.cmd**，首次启动会联网安装依赖。以后阅读和编辑都可离线进行。默认地址为 [127.0.0.1:4317](http://127.0.0.1:4317/)，只在本机监听。启动窗口按 Ctrl+C 可停止该窗口启动的服务。

也可以在项目根目录运行以下命令。

```powershell
npm.cmd ci
npm.cmd start
```

程序启动时只构建界面，页面内容随时从磁盘读取。网页每隔几秒和重新获得焦点时检查变化。若发现 SkyDive 或另一个窗口改了同一篇，保存会停下来让你对照两版。未保存的编辑只在当前页面内，离开前先按 Ctrl+S。

## 想到一点就记下来

- 打开游戏后点「记一笔」，直接追加到末尾。也可以选择「随手记」稍后归类。Ctrl+Enter 提交随记。
- 在项目对话里对 SkyDive 说「把这句补进某个游戏」「刚才那段年份记错了」「先存着，游戏名以后再找」就可以。网页不会将整库上传给 AI，助理通过项目目录读写文件。
- 新建游戏或设计专题后，直接点正文写作。在工具栏插入链接时可以从列表挑选已有条目。Ctrl+K 搜索标题和正文，点「链接到这里」找引用当前条目的其他文章。
- 选「编辑」后可粘贴、拖入或点图片按钮选择本地图片。点击图片可改图注或从正文移除。移除引用会保留原图文件，避免影响别处的引用。单图最多 15 MB，一批最多 33 MB。建议用 PNG、JPEG 或 WebP。
- 「Markdown」模式可处理原始文本。可视化编辑有时会调整段间空行或列表标记。脚注、原始 HTML 等扩展语法优先用源码编辑。

## 一份稿子，两种读法

每款游戏一个目录。文章用 `games/<游戏短名>/README.md`，相关图片紧挨着放在 `images/`。设计问题放在 `topics/<专题短名>/README.md`。暂时没有归属的想法放到 [随手记](../notes/inbox.md)。资料库也会读取这三个目录下的其他 `.md` 文件。

第一行写 `# 标题`，其余都可选。标题下独立的斜体行可写英文名、时期、类型，用「·」分开。导语前或后一张独立配图会出现在本地阅读页侧边。后续人物图和截图按正文顺序显示。以 `##` 开头的标题会进入本页目录。文件内链接和图片都从该文件所在的目录出发。

```md
# 游戏名

*小时候 · 冒险*

我还能想起的画面……

![第一次看到这座桥](images/bridge.png)

## 当时的玩法

这里可以链接到一个[设计问题](../../topics/freedom/README.md)。
```

## 保存到 GitHub

网页保存时只改本地文件，新增和改名会同步根目录的链接列表。直接用文本编辑器或 AI 改了文件，可运行 `node scripts/index.mjs` 重新生成目录。标题换了也不必移动原目录，旧链接会继续有效。

需要同步时，请 SkyDive 检查本次改动，将文章、图片和首页一起提交并推送。若手动操作，在已连接到私有仓库的项目中，可先运行 `node scripts/links.mjs` 和 `git status`，确认范围后运行以下命令。

```powershell
git add -- README.md games topics notes
git diff --cached --stat
git commit -m "补充游戏回忆"
git push
```

若从 GitHub 使用下载 ZIP 的方式打开，可以本地编辑，但不会带有 Git 连接。计划长期同步时，优先使用 Git 克隆仓库。

## 开发与校验

- `npm.cmd run build` 把 React、Tiptap 编辑器及样式编译进本地忽略目录 `.local/web/`。构建不复制任何文章或素材。
- `npm.cmd run check` 检查类型、索引、相对链接、图片和读写规则。
- `npm.cmd run test:browser` 使用本机 Chrome 或 Edge 在临时资料库测试，截图写入 `.local/tests/`。也可以用 `BROWSER_PATH` 指定 Chromium 可执行文件。
- 示例插画的生成信息见 [素材说明](artwork.md)。
