import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
export default defineConfig({ plugins: [react(), VitePWA({registerType:'autoUpdate',strategies:'injectManifest',srcDir:'src',filename:'sw.js',manifest:{name:'消防輪值',short_name:'消防輪值',lang:'zh-Hant',start_url:'/',display:'standalone',background_color:'#f4f5f7',theme_color:'#b82732',icons:[{src:'/icon-192.png',sizes:'192x192',type:'image/png'},{src:'/icon-512.png',sizes:'512x512',type:'image/png'},{src:'/icon.svg',sizes:'any',type:'image/svg+xml'}]},injectManifest:{globPatterns:['**/*.{js,css,html,svg,png,ico,wav}']}})] });
