chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    console.info('香港中小学申请助手已安装：档案仅保存在本机，不提供自动注册、密码处理或自动提交。');
  }
});
