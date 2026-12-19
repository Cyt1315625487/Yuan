# 抽抽乐

全中文的随机抽取工具：转盘 / 翻牌两种动画，支持分类、选项配图、权重、不重复抽取、历史记录和皮肤自定义。

## 安装

1. 打开 [Releases](https://github.com/Cyt1315625487/chouchoule/releases)，下载最新的 `chouchoule-x.x.x.apk`
2. 把 APK 发到手机上，用文件管理器打开并安装（系统提示“未知来源应用”时选择允许）
3. 支持安卓 7.0 及以上

## 特点

- **不联网**：应用没有申请任何权限，安装时不会询问任何授权，运行时也无法访问网络
- **数据只在本机**：分类、选项、配图、历史全部保存在应用自己的私有目录，不上传、不参与系统云备份和换机迁移
- **卸载即清空**：卸载应用后以上数据全部删除，重新安装等同于首次安装
- **无广告、无第三方组件**：页面打包在 APK 内部，由系统自带的 WebView 运行

## 从源码构建

需要 JDK 17 和 Android SDK（Platform 34、Build-Tools 34.0）。

```bash
cd android
gradle assembleRelease          # 没有 android/keystore/ 时使用调试签名
```

产物在 `android/app/build/outputs/apk/release/`。发布正式版需要把签名密钥放在 `android/keystore/`（见 `android/app/build.gradle`），密钥不要提交到仓库。

页面源码是仓库根目录的 `index.html`，修改后重新构建即可打进 APK，也可以直接用浏览器打开预览。

## 致谢

抽取引擎的加权抽取与不重复标记思路参考开源项目 RandomFlows（GPL-3.0）。
