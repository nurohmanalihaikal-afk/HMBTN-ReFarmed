package org.hmbtn.refarmed;

import android.app.Activity;
import android.content.Intent;
import android.graphics.*;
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

/** Animated Mineral Town account screen. */
public final class HMBTNAuthActivity extends Activity {
 private final ExecutorService executor=Executors.newSingleThreadExecutor();
 private LinearLayout root,form; private EditText server,username,email,displayName,password;
 private TextView status,registrationToggle; private Button login,register;
 private View[] registrationFields;
 private boolean registering=false;
 private static final int CREAM=Color.rgb(247,241,220), GOLD=Color.rgb(232,190,104), MUTED=Color.rgb(211,220,203);

 @Override public void onCreate(Bundle state){
  super.onCreate(state);
  getWindow().setStatusBarColor(Color.rgb(14,42,32));
  getWindow().setNavigationBarColor(Color.rgb(14,42,32));
  FrameLayout scene=new FrameLayout(this);
  scene.addView(new AnimatedFarmBackground(this),new FrameLayout.LayoutParams(-1,-1));

  root=new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL);
  root.setGravity(Gravity.CENTER_HORIZONTAL); root.setPadding(dp(22),dp(24),dp(22),dp(24));
  root.setBackgroundColor(0x22091C16);

  TextView eyebrow=new TextView(this); eyebrow.setText("MINERAL TOWN  •  ONLINE WORLD");
  eyebrow.setTextColor(GOLD); eyebrow.setTextSize(11); eyebrow.setTypeface(Typeface.DEFAULT,Typeface.BOLD);
  eyebrow.setLetterSpacing(.12f); add(root,eyebrow,0,dp(5),0,dp(8));

  TextView title=new TextView(this); title.setText("HARVEST MOON");
  title.setTextColor(CREAM); title.setTextSize(30); title.setTypeface(Typeface.DEFAULT,Typeface.BOLD);
  title.setGravity(Gravity.CENTER); add(root,title,0,0,0,dp(2));

  TextView subtitle=new TextView(this); subtitle.setText("BACK TO NATURE  •  BEGIN YOUR STORY");
  subtitle.setTextColor(MUTED); subtitle.setTextSize(10); subtitle.setLetterSpacing(.12f);
  subtitle.setGravity(Gravity.CENTER); add(root,subtitle,0,0,0,dp(20));

  form=new LinearLayout(this); form.setOrientation(LinearLayout.VERTICAL);
  form.setPadding(dp(18),dp(18),dp(18),dp(18));
  GradientDrawable panel=new GradientDrawable(); panel.setColor(0xE8142B22);
  panel.setCornerRadius(dp(22)); panel.setStroke(dp(1),0xAAE8BE68); form.setBackground(panel);

  TextView section=new TextView(this); section.setText("MASUK KE DUNIA FARM-MU");
  section.setTextColor(CREAM); section.setTextSize(17); section.setTypeface(Typeface.DEFAULT,Typeface.BOLD);
  add(form,section,0,0,0,dp(4));
  TextView help=new TextView(this); help.setText("Masuk atau buat akun untuk bermain bersama di Mineral Town.");
  help.setTextColor(MUTED); help.setTextSize(12); add(form,help,0,0,0,dp(15));

  server=new EditText(this);
  server.setText("https://hmbtn-refarmed-production.up.railway.app");
  server.setVisibility(View.GONE); // Endpoint is internal configuration, not a login field.

  username=field("Username");
  password=field("Password");
  password.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);
  email=field("Email untuk pendaftaran");
  displayName=field("Nama farmer");
  registrationFields=new View[]{email,displayName};
  for(View v:registrationFields)v.setVisibility(View.GONE);

  status=new TextView(this); status.setTextColor(GOLD); status.setTextSize(12);
  status.setPadding(dp(2),dp(5),dp(2),dp(8)); add(form,status,0,0,0,dp(2));

  login=new Button(this); login.setText("MASUK"); styleButton(login,true);
  add(form,login,0,dp(4),0,dp(8));

  register=new Button(this); register.setText("DAFTAR AKUN"); styleButton(register,false);
  register.setVisibility(View.GONE); add(form,register,0,dp(4),0,dp(8));

  registrationToggle=new TextView(this);
  registrationToggle.setText("Belum punya akun?  Daftar di sini");
  registrationToggle.setTextColor(GOLD); registrationToggle.setTextSize(13);
  registrationToggle.setGravity(Gravity.CENTER); registrationToggle.setPadding(dp(8),dp(12),dp(8),dp(8));
  add(form,registrationToggle,0,0,0,0);
  TextView forgotPassword=new TextView(this);
  forgotPassword.setText("Lupa akun / password?"); forgotPassword.setTextColor(GOLD);
  forgotPassword.setTextSize(13); forgotPassword.setGravity(Gravity.CENTER);
  forgotPassword.setPadding(dp(8),dp(10),dp(8),dp(4)); add(form,forgotPassword,0,0,0,0);
  forgotPassword.setOnClickListener(v->showPasswordRecovery());

  add(root,form,0,0,0,0);
  TextView footer=new TextView(this); footer.setText("FARM  •  FRIENDS  •  FOUR SEASONS");
  footer.setTextColor(0xFFE0E0C5); footer.setTextSize(10); footer.setGravity(Gravity.CENTER);
  footer.setLetterSpacing(.12f); LinearLayout.LayoutParams fp=new LinearLayout.LayoutParams(-1,-2);
  fp.topMargin=dp(17); root.addView(footer,fp);

  ScrollView scroll=new ScrollView(this); scroll.setFillViewport(true);
  scroll.setBackgroundColor(Color.TRANSPARENT); scroll.addView(root);
  scene.addView(scroll,new FrameLayout.LayoutParams(-1,-1)); setContentView(scene);

  registrationToggle.setOnClickListener(v->setRegistrationMode(!registering));
  login.setOnClickListener(v->authenticate(false));
  register.setOnClickListener(v->authenticate(true));
 }
 private int dp(int n){return (int)(n*getResources().getDisplayMetrics().density+.5f);}
 private void add(LinearLayout parent,View view,int l,int t,int r,int b){
  LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);
  p.setMargins(l,t,r,b); parent.addView(view,p);
 }
 private EditText field(String hint){
  EditText e=new EditText(this); e.setSingleLine(true); e.setTextSize(14);
  e.setHint(hint); e.setTextColor(CREAM); e.setHintTextColor(0xFFD0D8CD);
  e.setPadding(dp(14),dp(10),dp(14),dp(10));
  GradientDrawable bg=new GradientDrawable(); bg.setColor(0xDD294637);
  bg.setCornerRadius(dp(12)); bg.setStroke(dp(1),0x7799B58A); e.setBackground(bg);
  add(form,e,0,0,0,dp(9)); return e;
 }
 private void styleButton(Button b,boolean primary){
  b.setAllCaps(false); b.setTextSize(14); b.setTypeface(Typeface.DEFAULT,Typeface.BOLD);
  b.setTextColor(primary?Color.rgb(35,51,31):CREAM);
  GradientDrawable bg=new GradientDrawable(); bg.setColor(primary?GOLD:0xFF315B43);
  bg.setCornerRadius(dp(13)); if(!primary)bg.setStroke(dp(1),0xFFB1C88D);
  b.setBackground(bg); b.setElevation(dp(2)); b.setPadding(dp(12),dp(12),dp(12),dp(12));
 }
 private void setRegistrationMode(boolean enabled){
  registering=enabled;
  for(View v:registrationFields)v.setVisibility(enabled?View.VISIBLE:View.GONE);
  login.setVisibility(enabled?View.GONE:View.VISIBLE);
  register.setVisibility(enabled?View.VISIBLE:View.GONE);
  registrationToggle.setText(enabled?"Sudah punya akun?  Kembali ke masuk":"Belum punya akun?  Buat akun baru");
  status.setText("");
 }
 private void showPasswordRecovery(){
  EditText mail=new EditText(this); mail.setSingleLine(true); mail.setHint("Email terdaftar");
  mail.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS);
  new android.app.AlertDialog.Builder(this).setTitle("Lupa akun / password")
   .setMessage("Masukkan email akun. Kode pemulihan berlaku 30 menit.")
   .setView(mail).setNegativeButton("BATAL",null).setPositiveButton("KIRIM KODE",(d,w)->{
    String emailValue=mail.getText().toString().trim();
    if(emailValue.isEmpty()){status.setText("Masukkan email terdaftar.");return;}
    status.setText("Meminta kode pemulihan...");
    executor.execute(()->{
     try{
      JSONObject body=new JSONObject();body.put("email",emailValue);
      postRecovery("/auth/password-reset/request",body);
      runOnUiThread(()->showRecoveryCode(emailValue));
     }catch(Exception ex){String msg=ex.getMessage()==null?"Permintaan gagal":ex.getMessage();runOnUiThread(()->status.setText("Pemulihan gagal: "+msg));}
    });
   }).show();
 }
 private void showRecoveryCode(String emailValue){
  LinearLayout box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);box.setPadding(dp(8),dp(4),dp(8),0);
  EditText code=fieldForDialog("Kode 6 digit");code.setInputType(InputType.TYPE_CLASS_NUMBER);
  EditText next=fieldForDialog("Password baru (minimal 8 karakter)");next.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);
  box.addView(code);box.addView(next);
  new android.app.AlertDialog.Builder(this).setTitle("Buat password baru")
   .setMessage("Periksa email Anda. Kode berlaku 30 menit.")
   .setView(box).setNegativeButton("BATAL",null).setPositiveButton("SIMPAN",(d,w)->{
    String pin=code.getText().toString().trim(),pass=next.getText().toString();
    if(pin.length()!=6||pass.length()<8){status.setText("Kode harus 6 digit dan password minimal 8 karakter.");return;}
    status.setText("Memperbarui password...");
    executor.execute(()->{
     try{JSONObject body=new JSONObject();body.put("email",emailValue);body.put("code",pin);body.put("password",pass);
      postRecovery("/auth/password-reset/confirm",body);
      runOnUiThread(()->{status.setText("Password berhasil diganti. Silakan masuk.");username.setText(emailValue);password.setText("");});
     }catch(Exception ex){String msg=ex.getMessage()==null?"Kode tidak valid":ex.getMessage();runOnUiThread(()->status.setText("Gagal: "+msg));}
    });
   }).show();
 }
 private EditText fieldForDialog(String hint){
  EditText e=new EditText(this);e.setSingleLine(true);e.setTextSize(14);e.setHint(hint);
  e.setTextColor(CREAM);e.setHintTextColor(0xFFD0D8CD);return e;
 }
 private void postRecovery(String path,JSONObject body)throws Exception{
  HttpURLConnection conn=null;
  try{conn=(HttpURLConnection)new URL(server.getText().toString().trim().replaceAll("/+$","")+path).openConnection();
   conn.setRequestMethod("POST");conn.setConnectTimeout(12000);conn.setReadTimeout(12000);conn.setDoOutput(true);
   conn.setRequestProperty("Content-Type","application/json; charset=utf-8");
   try(OutputStream out=conn.getOutputStream()){out.write(body.toString().getBytes(StandardCharsets.UTF_8));}
   int statusCode=conn.getResponseCode();InputStream in=statusCode>=200&&statusCode<300?conn.getInputStream():conn.getErrorStream();
   ByteArrayOutputStream bytes=new ByteArrayOutputStream();if(in!=null){byte[] buf=new byte[1024];int n;while((n=in.read(buf))!=-1)bytes.write(buf,0,n);in.close();}
   String text=new String(bytes.toByteArray(),StandardCharsets.UTF_8);if(statusCode<200||statusCode>=300){
    String error=new JSONObject(text).optString("error","HTTP "+statusCode);throw new Exception(error);}
  }finally{if(conn!=null)conn.disconnect();}
 }
 private void authenticate(boolean create){
  final String base=server.getText().toString().trim().replaceAll("/+$","");
  final String user=username.getText().toString().trim(), pass=password.getText().toString();
  final String mail=email.getText().toString().trim(), farmerName=displayName.getText().toString().trim();
  if(!base.matches("^https://[^\\s]+$")||user.isEmpty()||pass.isEmpty()){
   status.setText("Isi username dan password.");return;
  }
  if(create&&(pass.length()<8||mail.isEmpty())){
   status.setText("Isi email dan gunakan password minimal 8 karakter.");return;
  }
  login.setEnabled(false);register.setEnabled(false);status.setText("Menghubungi server...");
  executor.execute(()->{HttpURLConnection c=null;try{
   JSONObject body=new JSONObject();
   if(create){body.put("username",user);body.put("email",mail);body.put("displayName",farmerName.isEmpty()?user:farmerName);}
   else body.put("login",user);
   body.put("password",pass);
   c=(HttpURLConnection)new URL(base+(create?"/auth/register":"/auth/login")).openConnection();
   c.setRequestMethod("POST");c.setConnectTimeout(12000);c.setReadTimeout(12000);c.setDoOutput(true);
   c.setRequestProperty("Content-Type","application/json; charset=utf-8");
   try(OutputStream out=c.getOutputStream()){out.write(body.toString().getBytes(StandardCharsets.UTF_8));}
   int code=c.getResponseCode();
   String contentType=c.getContentType();
   InputStream in=code>=200&&code<300?c.getInputStream():c.getErrorStream();
   ByteArrayOutputStream bytes=new ByteArrayOutputStream();
   if(in!=null){byte[] buf=new byte[2048];int n;while((n=in.read(buf))!=-1)bytes.write(buf,0,n);in.close();}
   String responseText=new String(bytes.toByteArray(),StandardCharsets.UTF_8).trim();
   if(responseText.isEmpty()) {
    throw new Exception("Server memberi respons kosong (HTTP "+code+"). Periksa server Codespaces dan port 8080.");
   }
   JSONObject result;
   try { result=new JSONObject(responseText); }
   catch(org.json.JSONException parseError) {
    String preview=responseText.length()>120?responseText.substring(0,120):responseText;
    throw new Exception("Respons server bukan JSON (HTTP "+code+", "+contentType+"): "+preview);
   }
   if(code<200||code>=300)throw new Exception(result.optString("error","HTTP "+code));
   String token=result.optString("token","");JSONObject player=result.optJSONObject("player");
   JSONObject account=result.optJSONObject("account");
   String name=player==null?user:player.optString("displayName",user);
   // The API exposes the authenticated role on both account and player.
   // Accept either authoritative response field so the Android-to-native GM flag is not lost.
   boolean isOwner=(account!=null && account.optBoolean("isOwner",false)) ||
       (player!=null && player.optBoolean("isOwner",false));
   if(token.length()<40)throw new Exception("Token sesi tidak valid dari server.");
   // Railway endpoint is fixed in this build; do not persist stale Codespaces URLs.
   runOnUiThread(()->{Intent i=new Intent(this,HMBTNActivity.class);
    i.putExtra("serverBase",base);i.putExtra("sessionToken",token);i.putExtra("displayName",name);i.putExtra("isOwner",isOwner);
    startActivity(i);password.setText("");login.setEnabled(true);register.setEnabled(true);});
  }catch(Exception ex){String msg=ex.getMessage()==null?"Koneksi gagal":ex.getMessage();
   runOnUiThread(()->{status.setText("Gagal: "+msg);login.setEnabled(true);register.setEnabled(true);});
  }finally{if(c!=null)c.disconnect();}});
 }
 @Override protected void onDestroy(){executor.shutdownNow();super.onDestroy();}

 /** Procedurally animated pastoral backdrop: drifting clouds, sun, hills and farm. */
 private static final class AnimatedFarmBackground extends View {
  private final Paint p=new Paint(3); private final long started=System.currentTimeMillis();
  private final float density;
  AnimatedFarmBackground(Activity a){super(a);density=a.getResources().getDisplayMetrics().density;setLayerType(View.LAYER_TYPE_SOFTWARE,null);}
  private void paint(Canvas c,int color){p.setColor(color);p.setStyle(Paint.Style.FILL);p.setShader(null);}
  @Override protected void onDraw(Canvas c){
   super.onDraw(c); float w=getWidth(),h=getHeight(); if(w<=0||h<=0)return;
   float t=(System.currentTimeMillis()-started)/1000f;
   p.setShader(new LinearGradient(0,0,0,h,0xFF8CC4C0,0xFFE5B978,Shader.TileMode.CLAMP));c.drawRect(0,0,w,h,p);p.setShader(null);
   paint(c,0xFFFFD77E); float sx=w*.78f,sy=h*.23f;
   c.drawCircle(sx,sy,dp(35),p); p.setColor(0x33FFF0B2);c.drawCircle(sx,sy,dp(52)+(float)Math.sin(t)*dp(3),p);
   drawCloud(c,w*(.12f+(t*.012f)%1.2f)-dp(60),h*.19f,1f);
   drawCloud(c,w*(.58f+(t*.008f)%1.3f)-dp(80),h*.12f,.72f);
   hill(c,-.10f,h*.52f,w*.52f,h*.23f,0xFF6C9C69);
   hill(c,.34f,h*.49f,w*.78f,h*.28f,0xFF4F8056);
   hill(c,.78f,h*.56f,w*.55f,h*.24f,0xFF376B4A);
   paint(c,0xFF315D3F); c.drawRect(0,h*.72f,w,h,p);
   p.setColor(0xFF6D9850);
   for(int i=0;i<7;i++){float y=h*(.75f+i*.045f); c.drawLine(0,y,w,y+dp(9),p);}
   drawHouse(c,w*.68f,h*.55f,dp(1.0f));
   drawTree(c,w*.18f,h*.64f,dp(1.0f));drawTree(c,w*.87f,h*.67f,dp(.8f));
   for(int i=0;i<18;i++){
    float x=(i*73f+(t*12f))%(w+dp(20))-dp(10);float y=h*(.77f+(i%5)*.043f);
    paint(c,(i%3==0)?0xFFFFE8A3:0xFFFFC6B5);c.drawCircle(x,y,dp(2.1f),p);
   }
   postInvalidateDelayed(45);
  }
  private float dp(float v){return v*density;}
  private void hill(Canvas c,float x,float y,float width,float height,int color){
   paint(c,color);Path path=new Path();path.moveTo(x*getWidth(),y);
   path.quadTo(x*getWidth()+width*.35f,y-height*.9f,x*getWidth()+width,y);
   path.lineTo(getWidth(),getHeight());path.lineTo(0,getHeight());path.close();c.drawPath(path,p);
  }
  private void drawCloud(Canvas c,float x,float y,float scale){
   c.save();c.translate(x,y);c.scale(scale,scale);paint(c,0xDDF8F3E5);
   c.drawCircle(0,0,dp(13),p);c.drawCircle(dp(15),-dp(7),dp(17),p);
   c.drawCircle(dp(34),0,dp(13),p);c.drawRoundRect(0,-dp(8),dp(35),dp(10),dp(9),dp(9),p);c.restore();
  }
  private void drawTree(Canvas c,float x,float y,float s){
   c.save();c.translate(x,y);c.scale(s,s);paint(c,0xFF684B35);c.drawRect(-dp(4),0,dp(4),dp(30),p);
   paint(c,0xFF2D6847);c.drawCircle(0,-dp(9),dp(22),p);c.drawCircle(-dp(13),0,dp(14),p);c.drawCircle(dp(13),0,dp(15),p);c.restore();
  }
  private void drawHouse(Canvas c,float x,float y,float s){
   c.save();c.translate(x,y);c.scale(s,s);
   paint(c,0xFFB8794A);c.drawRect(0,0,dp(86),dp(62),p);
   paint(c,0xFFE7C58D);c.drawRect(dp(8),dp(12),dp(78),dp(62),p);
   paint(c,0xFF754733);Path roof=new Path();roof.moveTo(-dp(8),dp(14));roof.lineTo(dp(42),-dp(20));roof.lineTo(dp(96),dp(14));roof.close();c.drawPath(roof,p);
   paint(c,0xFF49362B);c.drawRect(dp(34),dp(34),dp(53),dp(62),p);
   paint(c,0xFF9AC6C0);c.drawRect(dp(13),dp(24),dp(27),dp(39),p);c.restore();
  }
  @Override protected void onDetachedFromWindow(){super.onDetachedFromWindow();}
 }
}
