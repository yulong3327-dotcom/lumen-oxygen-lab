/**
 * ckeditor_4.12.1_full.zip
 * https://ckeditor.com/docs/ckeditor4/latest/api/CKEDITOR_config.html
 * @license Copyright (c) 2003-2019, CKSource - Frederico Knabben. All rights reserved.
 * For licensing, see https://ckeditor.com/legal/ckeditor-oss-license
 * https://github.com/ckeditor/ckeditor4
 */CKEDITOR.editorConfig=function(e){e.language="zh-cn",e.uiColor="#525963",e.toolbarCanCollapse=!0,e.width="100%",e.height="400px",e.fontSize_defaultLabel="28",e.fontSize_style={element:"span",styles:{"font-size":"#(size)"},overrides:[{element:"font",attributes:{size:null}}]},e.toolbar="Full",e.toolbar_Full=[["Undo","Redo","-","TextColor","BGColor","Format","Font","FontSize","Bold","Italic","Underline","Strike","-","Subscript","Superscript","NumberedList","BulletedList","-","JustifyLeft","JustifyCenter","JustifyRight","JustifyBlock","-","Table"]],window.__nb_config&&[!0,"true"].indexOf(window.__nb_config.__nb_hide_text_insert_pic)!==-1?e.toolbar_Full[0].push("SpecialChar"):e.toolbar_Full[0].push("Image","SpecialChar"),e.toolbarCanCollapse=!0,e.toolbarLocation="top",e.toolbarStartupExpanded=!1,e.resize_enabled=!1,e.removePlugins="elementspath",e.removeDialogTabs="image:advanced;link:advanced",e.skin="moono-dark"};
