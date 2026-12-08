window.__nb_domain = {
  userLoginApi: 'https://passport.nobook.com/v5/login/username',
  passportUrl: 'https://passport.nobook.com',
  baseUrl: 'https://www.nobook.com',
  accountUrl: 'https://account.nobook.com',
  cookieDomain: location.hostname,
};

var insert_config = {
  lan: '',
  learnGuidId: '180',
  __nb_hide_school: 'true',
  api: {
    checkLoginUrl: '',
    loginOutTUrl: '',
    storageUrl: 'https://storage-backend.nobook.com',
    activateUrl: 'https://activate-offline-backend.nobook.com',
    consoleUrl: 'https://console-v6.nobook.com',
    consolePcUrl: 'https://console-v6.nobook.com',
    passportUrl: 'https://passport.nobook.com',
    accountUrl: 'https://account.nobook.com',
    activePhoneUrl: 'https://activate-offline-front.nobook.com',
    buyVipBase: 'https://active.nobook.com',
    sharePhy: 'https://share-wuli.nobook.com',
    shareChem: 'https://share-huaxue.nobook.com',
    serverTimeHost: 'https://ntongji.nobook.com',
    originUrl: location.origin,
    nbHelp: 'https://help.nobook.com/nobook',
    perfectUrl: 'https://active-window.nobook.com',
    wechatAppletUrl: 'https://s.nobook.com/index.html',
    phywebexam: 'https://phywebexam.nobook.com',
    chemwebexam: 'https://chemwebexam.nobook.com',
    u5: {
      baseUrl: 'https://passport.nobook.com',
      list: {
        paymentUrl: 'payment/#/',
      }
    },
  }
};

window.__nb_config = insert_config;


window.__nb_sensors = {
  enabled: false,
  showlog: '',
  tenantName: 'nobook',
  project: 'nobook_prod'
};

// 离线关闭 Howxm，避免 sdk-body JSON.parse(undefined)
window.__nb_howxm = {
  appId: ''
};

window.__nb_sentry = {
  enabled: false
};

window.__nb_resolution = '';

window.__nb_hideNBElement = '';
window.__nb_hideUserPopver = '';
window.__nb_hideLoginRegister = '';
window.__nb_vipEndTip = '';
window.__nb_noWebTip = '';
window.__nb_loginEndTip = '';
window.__nb_resource_sort_type = '';

try {
  const arr = Object.keys(window).filter((item) => /^__nb_/.test(item));
  arr.forEach(key => {
    if (/^(true|false)$/ig.test(window[key])) {
      window[key] = /(true)/ig.test(window[key]);
    }
  });
  var debugConf = localStorage.getItem('DEBUG_MODEL_CONFIG');
  if (debugConf) {
    var debugConfObj = JSON.parse(debugConf);
    Object.keys(debugConfObj).map(function(key) {
      window[key] = debugConfObj[key];
    });
    alert('注意,已启用自定义环境变量,原有环境变量会被覆盖!');
  }
} catch (err) { }
window.__vip_rate_limit_config = {
      VIP_RATE_LIMIT_URL: 'https://storage-backend.nobook.com/experiment/v1/Play'
};
