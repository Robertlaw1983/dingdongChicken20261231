// 外部气泡窗口渲染入口：只负责接收文案并显示
const el = document.getElementById('bubble')!

window.petApi.onBubbleText((text: string) => {
  el.textContent = text
  el.classList.add('show')
})
