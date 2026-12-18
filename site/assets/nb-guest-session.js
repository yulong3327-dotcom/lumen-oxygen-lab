// Umi 的旧页面仍读取这些模型。访客状态由本地预览直接提供。
(() => {
  function* stayGuest() {}

  const loginModel = {
    namespace: "loginModel",
    state: {
      userInfo: null,
      userDefine: null,
      deviceInfo: null,
      netWorkConnect: navigator.onLine,
      loginStatus: "online",
      loginType: "online",
      visible: false,
      showConfirm: false,
      vipInfo: [false, false],
    },
    effects: {
      // 旧页面用 true 表示操作需要账号，应退出当前操作。
      *needShowLogin() {
        return true;
      },
      initUserToken: stayGuest,
      loginOut: stayGuest,
      setUserInfo: stayGuest,
      getUserDefine: stayGuest,
      showUserDefine: stayGuest,
      threeLogin: stayGuest,
    },
    reducers: {
      updateState(state, { payload }) {
        const netWorkConnect = payload?.netWorkConnect;
        if (typeof netWorkConnect !== "boolean" || netWorkConnect === state.netWorkConnect) {
          return state;
        }
        return { ...state, netWorkConnect };
      },
      clearUserDefine(state) {
        return state;
      },
    },
  };

  const wxSdkModel = {
    namespace: "wxSdkModel",
    state: { sdkReady: false },
    effects: {
      wxShareSet: stayGuest,
      wxSwitchTab: stayGuest,
      wxNavigateBack: stayGuest,
      wxRedirectTo: stayGuest,
      wxPostMessage: stayGuest,
    },
  };

  const howxmModel = {
    namespace: "howxmModel",
    state: {},
    effects: {
      hkIdentify: stayGuest,
      hkEventTest: stayGuest,
    },
  };

  // 旧手机号绑定和资料页面仍导入这两个入口。返回本地失败结果以结束请求状态。
  function phoneVerificationUnavailable({ showMessage, getCodeInfo }) {
    getCodeInfo();
    showMessage("本地实验预览使用访客模式。", false);
    return Promise.resolve();
  }

  function accountProfileUnavailable() {
    return Promise.resolve({ code: 403, data: null });
  }

  window.nbGuestSession = {
    loginModel,
    wxSdkModel,
    howxmModel,
    phoneVerificationUnavailable,
    accountProfileUnavailable,
  };
})();
