package org.hmbtn.refarmed;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.widget.*;
import org.json.JSONObject;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Modern account entry for the Harvest Moon BTN online prototype. */
public final class HMBTNAuthActivity extends Activity {
 private final ExecutorService executor=Executors.newSingleThreadExecutor();
 private LinearLayout root,form; private EditText server,username,email,displayName,password; private TextView status;
 private Button login,register;
 private static final int CREAM=Color.rgb(247,241,220), GOLD=Color.rgb(232,190,104), MUTED=Color.rgb(190,202,188);
 @Override public void onCreate(Bundle state){
  super.onCreate(state);
  getWindow().setStatusBarColor(Color.rgb(12,31,25));
  getWindow().setNavigationBarColor(Color.rgb(12,31,25));
  getWindow().getDecorView().setSystemUiVisibility(0);

  root=new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setGravity(Gravity.CENTER_HORIZONTAL);
  root.setPadding(dp(22),dp(28),dp(22),dp(28));
  GradientDrawable backdrop=new GradientDrawable(GradientDrawable.Orientation.TL_BR,
    new int[]{Color.rgb(15,49,38),Color.rgb(29,72,49),Color.rgb(12, thirty(), 29)});
  root.setBackground(backdrop);

  TextView eyebrow=new TextView(this); eyebrow.setText("MINERAL TOWN  •  ONLINE WORLD"); eyebrow.setTextColor(GOLD);
  eyebrow.setTextSize(11); eyebrow.setTypeface(Typeface.DEFAULT,Typeface.BOLD); eyebrow.setLetterSpacing(.12f);
  add(root,eyebrow,0,dp(5),0,dp(10));

  TextView title=new TextView(this); title.setText("HARVEST MOON"); title.setTextColor(CREAM);
  title.setTextSize(30); title.setTypeface(Typeface.DEFAULT,Typeface.BOLD); title.setGravity(Gravity.CENTER);
  add(root,title,0,0,0,dp(2));
  TextView subtitle=new TextView(this); subtitle.setText("BACK TO NATURE • BEGIN YOUR STORY");
  subtitle.setTextColor(MUTED); subtitle.setTextSize(10); subtitle.setLetterSpacing(.14f); subtitle.setGravity(Gravity.CENTER);
  add(root,subtitle,0,0,0,dp(24));

  form=new LinearLayout(this); form.setOrientation(LinearLayout.VERTICAL); form.setPadding(dp(18),dp(20),dp(18),dp(20));
  GradientDrawable panel=new GradientDrawable(); panel.setColor(0xE6192D25); panel.setCornerRadius(dp(22)); panel.setStroke(dp(1),0x668DBA86);
  form.setBackground(panel);
  TextView section=new TextView(this); section.setText("MASUK KE DUNIA FARM-MU"); section.setTextColor(CREAM);
  section.setTextSize(16); section.setTypeface(Typeface.DEFAULT,Typeface.BOLD);
  add(form,section,0,0,0,dp(5));
  TextView help=new TextView(this); help.setText("Masuk atau buat akun untuk bermain bersama."); help.setTextColor(MUTED); help.setTextSize(12);
  add(form,help,0,0,0,dp(18));

  server=field("Alamat server HTTPS"); username=field("Username"); email=field("Email (untuk pendaftaran)");
  displayName=field("Nama farmer"); password=field("Password (minimal 12 karakter)");
  password.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);
  status=new TextView(this); status.setTextColor(GOLD); status.setTextSize(12); status.setPadding(dp(2),dp(8),dp(2),dp(8)); add(form,status,0,0,0,dp(8));

  login=new Button(this); login.setText("MASUK"); styleButton(login,true); add(form,login,0,dp(4),0,dp(8));
  register=new Button(this); register.setText("BUAT AKUN BARU"); styleButton(register,false); add(form,register,0,0,0,0);
  add(root,form,0,0,0,0);

  TextView footer=new TextView(this); footer.setText("FARM • FRIENDS • FOUR SEASONS"); footer.setTextColor(0x99DCE7D5);
  footer.setTextSize(10); footer.setGravity(Gravity.CENTER); footer.setLetterSpacing(.12f);
  LinearLayout.LayoutParams fp=new LinearLayout.LayoutParams(-1,-2); fp.topMargin=dp(20); root.addView(footer,fp);

  ScrollView scroll=new ScrollView(this); scroll.setFillViewport(true); scroll.setBackgroundColor(Color.TRANSPARENT); scroll.addView(root); setContentView(scroll);
  server.setText(getSharedPreferences("hmbtn_online",0).getString("server","https://automatic-halibut-7r5xr5gx9xvhr5rg-8080.app.github.dev"));
  login.setOnClickListener(v->authenticate(false)); register.setOnClickListener(v->authenticate(true));
 }
 private int thirty(){return 30;}
 private int dp(int value){return (int)(value*getResources().getDisplayMetrics().density+.5f);}
 private void add(LinearLayout parent,View view,int left,int top,int right,int bottom){
  LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2); p.setMargins(left,top,right,bottom); parent.addView(view,p);
 }
 private EditText field(String hint){
  EditText e=new EditText(this); e.setSingleLine(true); e.setTextSize(14); e.setHint(hint); e.setTextColor(CREAM); e.setHintTextColor(0xFFB4C3B7);
  e.setPadding(dp(14),dp(11),dp(14),dp(11));
  GradientDrawable bg=new GradientDrawable(); bg.setColor(0xFF263D32); bg.setCornerRadius(dp(12)); bg.setStroke(dp(1),0x557FA17A);
  e.setBackground(bg); add(form,e,0,0,0,dp(10)); return e;
 }
 private void styleButton(Button b,boolean primary){
  b.setAllCaps(false); b.setTextSize(14); b.setTypeface(Typeface.DEFAULT,Typeface.BOLD); b.setTextColor(primary?Color.rgb(30,48,34):CREAM);
  GradientDrawable bg=new GradientDrawable(); bg.setColor(primary?GOLD:0xFF315B43); bg.setCornerRadius(dp(13)); if(!primary)bg.setStroke(dp(1),0xFF9AB887);
  b.setBackground(bg); b.setElevation(dp(2)); b.setPadding(dp(12),dp(12),dp(12),dp(12));
 }
 private void authenticate(boolean create){
  final String base=server.getText().toString().trim().replaceAll("/+$","");
  final String user=username.getText().toString().trim(), pass=password.getText().toString();
  final String mail=email.getText().toString().trim(), farmerName=displayName.getText().toString().trim();
  if(!base.matches("^https://[^\\s]+$")||user.isEmpty()||pass.isEmpty()){status.setText("Isi alamat HTTPS, username, dan password.");return;}
  if(create&&(pass.length()<12||mail.isEmpty())){status.setText("Isi email dan gunakan password minimal 12 karakter.");return;}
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
