import {CODEMAP} from "./data";
import {SiteFooter} from "./parts";

// 我来我见隐私政策（App Store 填这个地址：/apps/codemap/privacy/）。
// 内容都对照过 code_map 的代码（权限声明、联网的地方、诊断包），App 行为变了要同步改这里，
// 改的时候顺手更新“生效日期”。
const UPDATED = "2026 年 12 月 21 日";

export function CodemapPrivacy() {
    return <div className="site site--parchment site--doc">
        <div className="site__bg" aria-hidden/>
        <header className="topbar">
            <a className="topbar__brand" href="/apps/codemap/">
                <img src={CODEMAP.icon} alt=""/>
                <span>{CODEMAP.name}</span>
            </a>
            <nav className="topbar__nav">
                <a href="/apps/codemap/">介绍</a>
                <a href="/apps/">全部 App</a>
            </nav>
        </header>

        <article className="doc">
            <h1>隐私政策</h1>
            <p className="doc__date">我来我见 · 生效日期 {UPDATED}</p>

            <div className="doc__lead">
                <p>我来我见不收集你的足迹。</p>
                <p>没有账号，没有开发者的服务器，也不接入任何第三方统计、广告或数据分析服务。你走过的路线保存在本机；开启备份时，数据只同步到你的 iCloud 或你自己配置的云存储。</p>
            </div>

            <h2>我们使用的权限</h2>
            <table className="doc__table">
                <thead>
                <tr><th>权限</th><th>用来做什么</th></tr>
                </thead>
                <tbody>
                <tr>
                    <td>位置（包括“始终允许”和后台定位）</td>
                    <td>记录你走过的路线，用来揭开地图、点亮区县、计算进度和成就。定位数据只在你的手机上处理。</td>
                </tr>
                <tr>
                    <td>运动与健身</td>
                    <td>判断你在步行、乘车还是静止：静止时自动省电，移动时记得更准。</td>
                </tr>
                <tr>
                    <td>相机</td>
                    <td>给地点标记拍照。</td>
                </tr>
                <tr>
                    <td>照片（仅添加）</td>
                    <td>把标记里的图片存到你的相册。从相册选图使用系统选图器，我来我见读不到你的相册。</td>
                </tr>
                <tr>
                    <td>通知</td>
                    <td>在手机本地发出提醒：点亮新地方、第一次到达新城市、记录被系统停止等。没有远程推送。</td>
                </tr>
                </tbody>
            </table>
            <p>以上权限都可以随时在系统“设置”里关闭。</p>

            <h2>数据存在哪里</h2>
            <ul>
                <li>足迹、地点标记、游记和擦除记录保存在手机本地的数据库里，照片保存在 App 自己的存储空间里。</li>
                <li>存进 App 的照片会重新压缩，并去掉拍摄地点等附加信息。</li>
                <li>记录日志保存在手机上，只保留最近 7 天。</li>
                <li>手机的 iCloud 整机备份会像其他 App 一样包含这些数据。</li>
            </ul>

            <h2>备份</h2>
            <ul>
                <li><strong>iCloud 备份</strong>（默认开启）：存入你自己 Apple 账户下的 iCloud 私有数据库，只有你的 Apple 账户能访问。</li>
                <li><strong>自定义云存储</strong>（默认关闭）：只有你在设置里填写了自己的 S3 兼容存储后才会使用，备份直接传到你指定的存储桶。存储的访问密钥保存在手机的钥匙串里。</li>
                <li>备份内容包括轨迹点、标记、游记、擦除记录、手动点亮和照片，用于换手机或重装后恢复。</li>
            </ul>

            <h2>会连接哪些网络服务</h2>
            <ul>
                <li><strong>Apple 地图</strong>：显示底图和地名。</li>
                <li><strong>你的 iCloud</strong>：开启 iCloud 备份时。</li>
                <li><strong>你配置的云存储</strong>：开启自定义云存储时。</li>
            </ul>
            <p>行政区划、地标、成就等数据随 App 一起安装，使用中不再下载。除此之外，我来我见不向任何地方发送数据。</p>

            <h2>我们不做的事</h2>
            <ul>
                <li>不需要注册或登录，不收集你的姓名、手机号、邮箱。</li>
                <li>不收集、不上传你的位置和足迹。</li>
                <li>不使用第三方 SDK，没有统计、崩溃上报和广告。</li>
                <li>不出售、不共享任何数据。</li>
            </ul>

            <h2>诊断信息</h2>
            <p>遇到问题时，你可以在“设置 → 帮助与反馈 → 导出诊断信息”里主动生成一份诊断包。它包含足迹数据库的快照、最近 7 天的记录日志和定位样本，以及机型、系统版本、电量、权限状态等设备信息，不包含照片。</p>
            <p>诊断包在手机上加密，只有开发者能打开。生成后会弹出系统分享面板，发不发、发给谁完全由你决定；我来我见不会自动上传。</p>

            <h2>你可以怎样管理数据</h2>
            <ul>
                <li><strong>擦除路线</strong>：地图上“更多 → 擦除轨迹”，用画笔、圈选或时间段擦掉，可以撤销。</li>
                <li><strong>彻底删除</strong>：在“设置 → 擦除记录”里对某次擦除选择“彻底删除”，被擦掉的轨迹点会从手机和备份中一并删除。</li>
                <li><strong>删除照片</strong>：在“设置 → 数据 → 图片”里单张或批量删除，备份中的副本同时删除。</li>
                <li><strong>删除备份</strong>：在备份设置里关闭某个备份后，可以删除这份备份。</li>
                <li><strong>删除全部数据</strong>：删除 App，手机上的全部数据随之删除。</li>
            </ul>

            <h2>政策更新</h2>
            <p>如果 App 处理数据的方式发生变化，我们会更新本页面并修改上方的生效日期。</p>

            <h2>联系我们</h2>
            <p>对隐私政策或 App 有任何问题，欢迎发邮件到 <a className="doc__mail" href="mailto:i@intmian.com">i@intmian.com</a>。</p>
        </article>

        <SiteFooter/>
    </div>;
}
