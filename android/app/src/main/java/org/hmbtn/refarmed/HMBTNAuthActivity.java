package org.hmbtn.refarmed;
import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.text.InputType;
import android.widget.*;
import org.json.JSONObject;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** HTTPS account entry for the MMO prototype. Passwords are not persisted. */
public final class HMBTNAuthActivity extends Activity {
 private final ExecutorService executor=Executors.newSingleThreadExecutor();
 private LinearLayout root; private EditText server,username,email,displayName,password; private TextView status;
 private Button login,register;
 @Override public void onCreate(Bundle state){
  super.onCreate(state); root=new LinearLayout(this); root.setOrientation(1); root.setPadding(28,20,28,20); root.setBackgroundColor(Color.rgb(24,35,28));
  TextView title=new TextView(this); title.setText("HARVEST MOON BTN — ONLINE"); title.setTextColor(Color.WHITE); title.setTextSize(22); root.addView(title);
  server=field("Alamat server HTTPS"); username=field("Username"); email=field("Email (daftar)"); displayName=field("Nama farmer (daftar)");
  password=field("Password minimal 12 karakter"); password.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);
  status=new TextView(this); status.setTextColor(Color.WHITE); root.addView(status);
  login=new Button(this); login.setText("MASUK"); register=new Button(this); register.setText("DAFTAR AKUN"); root.addView(login); root.addView(register); ScrollView scroll=new ScrollView(this); scroll.setFillViewport(true); scroll.addView(root); setContentView(scroll);
  server.setText(getSharedPreferences("hmbtn_online",0).getString("server","https://automatic-halibut-7r5xr5gx9xvhr5rg-8080.app.github.dev"));
  login.setOnClickListener(v->authenticate(false)); register.setOnClickListener(v->authenticate(true));
 }
 private EditText field(String hint){ EditText e=new EditText(this); e.setSingleLine(true); e.setHint(hint); e.setTextColor(Color.WHITE); e.setHintTextColor(Color.LTGRAY); root.addView(e); return e; }
 private void authenticate(boolean create){
  final String base=server.getText().toString().trim().replaceAll("/+$","");
  final String user=username.getText().toString().trim(), pass=password.getText().toString();
  final String mail=email.getText().toString().trim(), farmerName=displayName.getText().toString().trim();
  if(!base.matches("^https://[^\\s]+$")||user.isEmpty()||pass.isEmpty()){status.setText("Isi alamat HTTPS, username, dan password.");return;}
  if(create&&pass.length()<12){status.setText("Password harus minimal 12 karakter.");return;}
  login.setEnabled(false);register.setEnabled(false);status.setText("Menghubungi server...");
  executor.execute(()->{HttpURLConnection c=null;try{
   JSONObject body=new JSONObject(); if(create){body.put("username",user);body.put("email",mail);body.put("displayName",farmerName.isEmpty()?user:farmerName);}else body.put("login",user);body.put("password",pass);
   c=(HttpURLConnection)new URL(base+(create?"/auth/register":"/auth/login")).openConnection();c.setRequestMethod("POST");c.setConnectTimeout(12000);c.setReadTimeout(12000);c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json; charset=utf-8");
   try(OutputStream out=c.getOutputStream()){out.write(body.toString().getBytes(StandardCharsets.UTF_8));}
   int code=c.getResponseCode();InputStream in=code>=200&&code<300?c.getInputStream():c.getErrorStream();ByteArrayOutputStream bytes=new ByteArrayOutputStream();
   if(in!=null){byte[] b=new byte[2048];int n;while((n=in.read(b))!=-1)bytes.write(b,0,n);in.close();}
   JSONObject result=new JSONObject(new String(bytes.toByteArray(),StandardCharsets.UTF_8));
   if(code<200||code>=300)throw new Exception(result.optString("error","HTTP "+code));
   String token=result.optString("token","");JSONObject player=result.optJSONObject("player");String name=player==null?user:player.optString("displayName",user);
   if(token.length()<40)throw new Exception("Token sesi tidak valid dari server.");
   getSharedPreferences("hmbtn_online",0).edit().putString("server",base).apply();
   runOnUiThread(()->{Intent i=new Intent(this,HMBTNActivity.class);i.putExtra("serverBase",base);i.putExtra("sessionToken",token);i.putExtra("displayName",name);startActivity(i);password.setText("");login.setEnabled(true);register.setEnabled(true);});
  }catch(Exception ex){String msg=ex.getMessage()==null?"Koneksi gagal":ex.getMessage();runOnUiThread(()->{status.setText("Gagal: "+msg);login.setEnabled(true);register.setEnabled(true);});}finally{if(c!=null)c.disconnect();}});
 }
 @Override protected void onDestroy(){executor.shutdownNow();super.onDestroy();}
}