FROM nginx:alpine

# 复制静态站点、配图、模块化 JS 与全部数据文件
COPY index.html styles.css app.js manifest.json /usr/share/nginx/html/
COPY js /usr/share/nginx/html/js
COPY assets /usr/share/nginx/html/assets
COPY data /usr/share/nginx/html/data

# 对 live-status.json 关闭长缓存，确保直播当天即时刷新
RUN printf 'server {\n\
  listen 80;\n\
  server_name _;\n\
  root /usr/share/nginx/html;\n\
  index index.html;\n\
  location = /data/live-status.json {\n\
    add_header Cache-Control "no-store, max-age=0";\n\
  }\n\
  location / {\n\
    try_files $uri $uri/ /index.html;\n\
  }\n\
}\n' > /etc/nginx/conf.d/default.conf
