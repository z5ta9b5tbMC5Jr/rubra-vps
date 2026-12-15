; Rubra VPS: installer pages and texts.
;
; @author Bypass-dev
; @copyright 2026 Bypass-dev
; @license MIT

!macro customWelcomePage
  !insertmacro skipPageIfUpdated
  !define MUI_WELCOMEPAGE_TITLE "$(RubraWelcomeTitle)"
  !define MUI_WELCOMEPAGE_TEXT "$(RubraWelcomeText)"
  !insertmacro MUI_PAGE_WELCOME
!macroend

!macro customPageAfterChangeDir
  !define MUI_FINISHPAGE_TITLE "$(RubraFinishTitle)"
  !define MUI_FINISHPAGE_TEXT "$(RubraFinishText)"
  !define MUI_FINISHPAGE_RUN_TEXT "$(RubraLaunchText)"
!macroend

!macro customHeader
  LangString RubraWelcomeTitle ${LANG_PORTUGUESEBR} "Instalar o Rubra VPS"
  LangString RubraWelcomeText ${LANG_PORTUGUESEBR} "Use o Rubra para conectar seus assistentes de IA às VPS que você autorizar.$\r$\n$\r$\nEscolha onde instalar o aplicativo. Ao abrir o Rubra, ele procura o Codex, o Claude Code e o Claude Desktop."
  LangString RubraFinishTitle ${LANG_PORTUGUESEBR} "Rubra VPS instalado"
  LangString RubraFinishText ${LANG_PORTUGUESEBR} "Abra o Rubra e consulte a aba Assistentes para ver quais assistentes estão configurados."
  LangString RubraLaunchText ${LANG_PORTUGUESEBR} "Abrir o Rubra VPS"
  LangString RubraWelcomeTitle ${LANG_ENGLISH} "Install Rubra VPS"
  LangString RubraWelcomeText ${LANG_ENGLISH} "Use Rubra to connect your AI assistants to the VPS hosts you authorize.$\r$\n$\r$\nChoose where to install the app. Rubra looks for Codex, Claude Code, and Claude Desktop when you open it."
  LangString RubraFinishTitle ${LANG_ENGLISH} "Rubra VPS is installed"
  LangString RubraFinishText ${LANG_ENGLISH} "Open Rubra and check the Assistentes tab to see which assistants are configured."
  LangString RubraLaunchText ${LANG_ENGLISH} "Open Rubra VPS"
!macroend
