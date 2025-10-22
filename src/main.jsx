import React from 'react';
import { createRoot } from 'react-dom/client';

// API設定
const GEMINI_API_KEY = 'AIzaSyA839H6n-XTchhMH9v0FbnQeMAHhjpcChw';
const YOUTUBE_API_KEY = 'AIzaSyA839H6n-XTchhMH9v0FbnQeMAHhjpcChw'; // 同じAPIキーを使用
const GEMINI_API_URL = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-exp:generateContent`;
const YOUTUBE_API_URL = 'https://www.googleapis.com/youtube/v3/search';

// アプリケーションのメインコンポーネント
const App = () => {
  const [appState, setAppState] = React.useState('HOME');
  const [thumbnailResults, setThumbnailResults] = React.useState([]);
  const [uploadedImage, setUploadedImage] = React.useState(null);
  const [errorMessage, setErrorMessage] = React.useState('');
  const [isLoading, setIsLoading] = React.useState(false);
  const [youtubeApiKey, setYoutubeApiKey] = React.useState('');
  const [analysisResult, setAnalysisResult] = React.useState(null);

  const toBase64 = (file) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.onerror = (error) => reject(error);
    });

  const handleImageUpload = async (file) => {
    // APIキーのチェック
    if (!youtubeApiKey.trim()) {
      setErrorMessage('YouTube APIキーを入力してください。');
      setAppState('ERROR');
      return;
    }

    setAppState('LOADING');
    setUploadedImage(URL.createObjectURL(file));
    setIsLoading(true);

    try {
      const base64Image = await toBase64(file);
      
      // Gemini APIを使用して画像を分析
      const response = await fetch(`${GEMINI_API_URL}?key=${GEMINI_API_KEY}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          contents: [{
            parts: [
              {
                text: "この画像を詳細に分析してください。以下の要素を抽出してください：\n\n1. OCR（光学文字認識）: 画像内のすべてのテキストを正確に読み取ってください\n2. 画像のトーン: 色合い、明度、彩度などの視覚的特徴\n3. 構図: レイアウト、配置、バランス\n4. 感情的な要素: 画像から感じ取れる感情や雰囲気\n\n特に重要なのは、OCRで読み取ったテキストです。そのテキストを基に、YouTubeで検索する際のキーワード候補を3-5個提案してください。テキストが含まれていない場合は、画像の視覚的特徴から推測されるキーワードを提案してください。\n\n必ず以下の形式で回答してください：\n\nOCR結果: [読み取ったテキスト]\n画像トーン: [色合いや雰囲気]\n検索キーワード候補: キーワード1, キーワード2, キーワード3, キーワード4, キーワード5\n\n注意: 検索キーワード候補は必ず5個のキーワードをカンマ区切りで出力してください。"
              },
              {
                inline_data: {
                  mime_type: file.type,
                  data: base64Image
                }
              }
            ]
          }],
          generationConfig: {
            temperature: 0.7,
            topK: 40,
            topP: 0.95,
            maxOutputTokens: 1024,
          }
        })
      });

      if (!response.ok) {
        throw new Error(`API エラー: ${response.status}`);
      }

      const data = await response.json();
      
      // Gemini APIの応答を解析してOCR結果とキーワードを抽出
      const generatedText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
      
      // OCR結果とキーワードを抽出
      const analysisResult = parseGeminiAnalysis(generatedText);
      
      // 分析結果を保存
      setAnalysisResult(analysisResult);
      
      // YouTube APIで動画を検索（複数のキーワードで検索）
      const youtubeResults = await searchYouTubeVideosWithKeywords(analysisResult.keywords);
      
      // 関連性の高い動画のみをフィルタリング
      const filteredResults = filterRelevantVideos(youtubeResults, analysisResult);
      
      setThumbnailResults(filteredResults);
      setAppState('RESULTS');
    } catch (error) {
      console.error('Gemini API エラー:', error);
      setErrorMessage(error.message || "画像の分析中にエラーが発生しました。");
      setAppState('ERROR');
    } finally {
      setIsLoading(false);
    }
  };

  // Gemini APIの応答を解析してOCR結果とキーワードを抽出する関数
  const parseGeminiAnalysis = (text) => {
    console.log('Gemini API応答:', text); // デバッグ用
    
    const result = {
      ocrText: '',
      imageTone: '',
      keywords: []
    };

    // OCR結果を抽出（複数のパターンで試行）
    let ocrMatch = text.match(/OCR結果:\s*(.+?)(?=\n|$)/i);
    if (!ocrMatch) {
      ocrMatch = text.match(/OCR結果:\s*(.+)/i);
    }
    if (ocrMatch) {
      result.ocrText = ocrMatch[1].trim();
    }

    // 画像トーンを抽出（複数のパターンで試行）
    let toneMatch = text.match(/画像トーン:\s*(.+?)(?=\n|$)/i);
    if (!toneMatch) {
      toneMatch = text.match(/画像トーン:\s*(.+)/i);
    }
    if (toneMatch) {
      result.imageTone = toneMatch[1].trim();
    }

    // 検索キーワード候補を抽出（複数のパターンで試行）
    let keywordsMatch = text.match(/検索キーワード候補:\s*(.+?)(?=\n|$)/i);
    if (!keywordsMatch) {
      keywordsMatch = text.match(/キーワード候補:\s*(.+?)(?=\n|$)/i);
    }
    if (!keywordsMatch) {
      keywordsMatch = text.match(/検索キーワード:\s*(.+?)(?=\n|$)/i);
    }
    if (!keywordsMatch) {
      keywordsMatch = text.match(/検索キーワード候補:\s*(.+)/i);
    }
    if (!keywordsMatch) {
      keywordsMatch = text.match(/キーワード:\s*(.+?)(?=\n|$)/i);
    }
    
    if (keywordsMatch) {
      const keywordsText = keywordsMatch[1].trim();
      result.keywords = keywordsText.split(/[,、]/).map(k => k.trim()).filter(k => k.length > 0);
      console.log('抽出されたキーワード:', result.keywords); // デバッグ用
    } else {
      console.log('キーワード抽出に失敗しました。テキスト:', text); // デバッグ用
    }

    // キーワードが抽出できない場合は、OCRテキストからキーワードを生成
    if (result.keywords.length === 0 && result.ocrText) {
      result.keywords = extractKeywordsFromText(result.ocrText);
    }

    // デフォルトのキーワードを追加
    if (result.keywords.length === 0) {
      result.keywords = ['YouTube', 'サムネイル', 'デザイン'];
    }

    console.log('解析結果:', result); // デバッグ用
    return result;
  };

  // テキストからキーワードを抽出する関数
  const extractKeywordsFromText = (text) => {
    console.log('キーワード抽出対象テキスト:', text); // デバッグ用
    
    const keywords = [];
    
    // 重要なキーワードを抽出（スーツ関連を強化）
    const importantKeywords = [
      'スーツ', 'ビジネス', '経営者', '高級', 'ブランド', 'ファッション',
      '幸せ', '選ばれる', '至高', '一流', 'Makinoya', 'テーラー',
      'ダークブルー', 'ネイビー', '黒', 'グレー', '紺', '青色',
      '通称', '呼ぶ', '着', '採寸', 'オーダー', '仕立て',
      '密着', 'シリーズ', '特別企画', '作ってみた', '見えない', 'こだわり',
      '差をつける', 'サクセス', '株式会社', '代表取締役'
    ];
    
    // テキストから重要なキーワードを検索
    importantKeywords.forEach(keyword => {
      if (text.includes(keyword)) {
        keywords.push(keyword);
      }
    });
    
    // テキストを単語に分割して追加のキーワードを抽出
    const words = text.split(/[、。\s「」『』（）()]/).filter(word => 
      word.length >= 2 && word.length <= 10 && !keywords.includes(word)
    );
    
    // 重複を避けてキーワードを追加
    words.forEach(word => {
      if (keywords.length < 5 && !keywords.includes(word)) {
        keywords.push(word);
      }
    });
    
    // スーツ関連のキーワードが含まれている場合は、関連キーワードを追加
    if (keywords.some(k => ['スーツ', 'ビジネス', '経営者', 'Makinoya'].includes(k))) {
      const relatedKeywords = ['ビジネススーツ', 'オーダースーツ', 'テーラー', 'ファッション', '経営者向け'];
      relatedKeywords.forEach(keyword => {
        if (!keywords.includes(keyword) && keywords.length < 5) {
          keywords.push(keyword);
        }
      });
    }
    
    console.log('抽出されたキーワード:', keywords); // デバッグ用
    return keywords.slice(0, 5);
  };

  // 複数のキーワードでYouTube動画を検索する関数
  const searchYouTubeVideosWithKeywords = async (keywords) => {
    const allResults = [];
    
    for (const keyword of keywords.slice(0, 3)) { // 最大3つのキーワードで検索
      try {
        const response = await fetch(
          `${YOUTUBE_API_URL}?part=snippet&q=${encodeURIComponent(keyword)}&type=video&maxResults=10&key=${youtubeApiKey}`
        );
        
        if (!response.ok) {
          console.warn(`キーワード "${keyword}" での検索に失敗: ${response.status}`);
          continue;
        }
        
        const data = await response.json();
        
        if (data.items) {
          const keywordResults = data.items.map((item, index) => ({
            title: item.snippet.title,
            description: item.snippet.description.substring(0, 150) + '...',
            imageUrl: item.snippet.thumbnails.medium?.url || item.snippet.thumbnails.default?.url,
            videoUrl: `https://www.youtube.com/watch?v=${item.id.videoId}`,
            channelTitle: item.snippet.channelTitle,
            publishedAt: new Date(item.snippet.publishedAt).toLocaleDateString('ja-JP'),
            searchKeyword: keyword,
            rawData: item
          }));
          
          allResults.push(...keywordResults);
        }
      } catch (error) {
        console.error(`キーワード "${keyword}" での検索エラー:`, error);
      }
    }
    
    return allResults;
  };

  // 関連性の高い動画のみをフィルタリングする関数
  const filterRelevantVideos = (videos, analysisResult) => {
    if (videos.length === 0) {
      return [{
        title: "検索結果が見つかりませんでした",
        description: "指定されたキーワードで関連する動画が見つかりませんでした。",
        imageUrl: "https://via.placeholder.com/300x200/FF6B6B/FFFFFF?text=No+Results",
        videoUrl: "#",
        channelTitle: "エラー",
        publishedAt: "不明",
        similarity: 0.0
      }];
    }

    // 重複を除去
    const uniqueVideos = videos.filter((video, index, self) => 
      index === self.findIndex(v => v.videoUrl === video.videoUrl)
    );

    // 関連性スコアを計算
    const scoredVideos = uniqueVideos.map(video => {
      let relevanceScore = 0;
      
      // OCRテキストとの関連性をチェック
      if (analysisResult.ocrText) {
        const ocrWords = analysisResult.ocrText.toLowerCase().split(/\s+/);
        const titleWords = video.title.toLowerCase().split(/\s+/);
        const descriptionWords = video.description.toLowerCase().split(/\s+/);
        
        ocrWords.forEach(ocrWord => {
          if (titleWords.some(word => word.includes(ocrWord) || ocrWord.includes(word))) {
            relevanceScore += 3;
          }
          if (descriptionWords.some(word => word.includes(ocrWord) || ocrWord.includes(word))) {
            relevanceScore += 1;
          }
        });
      }
      
      // キーワードとの関連性をチェック
      analysisResult.keywords.forEach(keyword => {
        if (video.title.toLowerCase().includes(keyword.toLowerCase())) {
          relevanceScore += 2;
        }
        if (video.description.toLowerCase().includes(keyword.toLowerCase())) {
          relevanceScore += 1;
        }
      });
      
      // チャンネル名の関連性
      if (analysisResult.keywords.some(keyword => 
        video.channelTitle.toLowerCase().includes(keyword.toLowerCase())
      )) {
        relevanceScore += 1;
      }
      
      return {
        ...video,
        relevanceScore,
        similarity: Math.min(relevanceScore / 10, 1.0) // 0-1の範囲に正規化
      };
    });

    // 関連性スコアでソートして上位6件を返す
    return scoredVideos
      .sort((a, b) => b.relevanceScore - a.relevanceScore)
      .slice(0, 6)
      .map(video => ({
        title: video.title,
        description: video.description,
        imageUrl: video.imageUrl,
        videoUrl: video.videoUrl,
        channelTitle: video.channelTitle,
        publishedAt: video.publishedAt,
        similarity: video.similarity
      }));
  };

  const handleSearchAgain = () => {
    setAppState('HOME');
    setThumbnailResults([]);
    setUploadedImage(null);
    setErrorMessage('');
    setAnalysisResult(null);
  };

  const HomeScreen = ({ onImageUpload, youtubeApiKey, onApiKeyChange }) => (
    <div className="min-h-screen flex flex-col items-center justify-center p-8">
      <div className="bg-white rounded-lg shadow-lg p-8 max-w-md w-full text-center">
        <h1 className="text-3xl font-bold text-gray-800 mb-6">
          サムネイル・インスピレーション・ファインダー
        </h1>
        <p className="text-gray-600 mb-8">
          画像をアップロードして、似たようなサムネイルを見つけましょう
        </p>
        <div className="space-y-4">
          <div className="text-left">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              YouTube APIキー
            </label>
            <input
              type="text"
              value={youtubeApiKey}
              onChange={(e) => onApiKeyChange(e.target.value)}
              placeholder="YouTube Data API v3のキーを入力"
              className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
            />
            <p className="text-xs text-gray-500 mt-1">
              Google Cloud ConsoleでYouTube Data API v3を有効にしたAPIキーを入力してください
            </p>
          </div>
          <div className="border-2 border-dashed border-gray-300 rounded-lg p-6 text-center hover:border-gray-400 transition-colors">
            <input
              type="file"
              accept="image/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  console.log('ファイルが選択されました:', file.name);
                  onImageUpload(file);
                }
              }}
              className="hidden"
              id="file-upload"
            />
            <label
              htmlFor="file-upload"
              className="cursor-pointer block"
            >
              <div className="text-4xl mb-2">📁</div>
              <div className="text-lg font-medium text-gray-700 mb-1">
                画像ファイルを選択
              </div>
              <div className="text-sm text-gray-500">
                クリックしてファイルを選択するか、ドラッグ&ドロップしてください
              </div>
            </label>
          </div>
          <p className="text-sm text-gray-500">
            JPG、PNG、GIF形式の画像を選択してください
          </p>
        </div>
      </div>
    </div>
  );

  const LoadingScreen = () => (
    <div className="min-h-screen flex flex-col items-center justify-center">
      <div className="bg-white rounded-lg shadow-lg p-8 max-w-md w-full text-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto mb-4"></div>
        <h2 className="text-xl font-semibold text-gray-800 mb-2">分析中...</h2>
        <p className="text-gray-600">画像を分析して類似のサムネイルを検索しています</p>
      </div>
    </div>
  );

  const ResultsScreen = ({ results, uploadedImage, analysisResult, onSearchAgain }) => (
    <div className="min-h-screen p-8">
      <div className="max-w-6xl mx-auto">
        <div className="bg-white rounded-lg shadow-lg p-6 mb-6">
          <h2 className="text-2xl font-bold text-gray-800 mb-4">分析結果</h2>
          
          {/* アップロード画像とOCR結果の表示 */}
          <div className="grid md:grid-cols-2 gap-6 mb-6">
            {/* アップロード画像 */}
            <div className="text-center">
              <img 
                src={uploadedImage} 
                alt="アップロード画像" 
                className="w-full max-w-sm h-48 object-cover rounded-lg mx-auto mb-4"
              />
              <h3 className="font-semibold text-gray-700 mb-2">アップロードした画像</h3>
            </div>
            
            {/* OCR結果とデバッグ情報 */}
            <div className="text-left">
              <h3 className="font-semibold text-gray-700 mb-4">画像分析結果</h3>
              
              {analysisResult && (
                <div className="space-y-4">
                  {/* OCR結果 */}
                  <div>
                    <h4 className="font-medium text-gray-600 mb-2">📝 OCR結果（読み取ったテキスト）:</h4>
                    <div className="bg-gray-100 p-3 rounded-lg">
                      <p className="text-sm text-gray-800">
                        {analysisResult.ocrText || 'テキストが検出されませんでした'}
                      </p>
                    </div>
                  </div>
                  
                  {/* 画像トーン */}
                  <div>
                    <h4 className="font-medium text-gray-600 mb-2">🎨 画像トーン:</h4>
                    <div className="bg-gray-100 p-3 rounded-lg">
                      <p className="text-sm text-gray-800">
                        {analysisResult.imageTone || '分析中...'}
                      </p>
                    </div>
                  </div>
                  
                  {/* 検索キーワード */}
                  <div>
                    <h4 className="font-medium text-gray-600 mb-2">🔍 検索キーワード:</h4>
                    <div className="bg-blue-50 p-3 rounded-lg">
                      <div className="flex flex-wrap gap-2">
                        {analysisResult.keywords.map((keyword, index) => (
                          <span 
                            key={index}
                            className="px-2 py-1 bg-blue-200 text-blue-800 text-xs rounded-full"
                          >
                            {keyword}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
          
          <div className="flex justify-center">
            <button 
              onClick={onSearchAgain}
              className="px-6 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors"
            >
              新しい画像を検索
            </button>
          </div>
        </div>
        
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {results.map((result, index) => (
            <div key={index} className="bg-white rounded-lg shadow-lg overflow-hidden">
              <img 
                src={result.imageUrl} 
                alt={result.title}
                className="w-full h-48 object-cover"
              />
              <div className="p-4">
                <h3 className="font-semibold text-gray-800 mb-2 line-clamp-2">{result.title}</h3>
                <p className="text-sm text-gray-600 mb-2 line-clamp-2">{result.description}</p>
                <div className="text-xs text-gray-500 mb-3">
                  <p>チャンネル: {result.channelTitle}</p>
                  <p>公開日: {result.publishedAt}</p>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-blue-600 font-medium">
                    類似度: {Math.round(result.similarity * 100)}%
                  </span>
                  <a 
                    href={result.videoUrl} 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="px-3 py-1 bg-red-500 text-white text-sm rounded hover:bg-red-600 transition-colors"
                  >
                    YouTubeで見る
                  </a>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  const ErrorScreen = ({ errorMessage, onRetry }) => (
    <div className="min-h-screen flex flex-col items-center justify-center p-8">
      <div className="bg-white rounded-lg shadow-lg p-8 max-w-md w-full text-center">
        <div className="text-red-500 text-6xl mb-4">⚠️</div>
        <h2 className="text-2xl font-bold text-gray-800 mb-4">エラーが発生しました</h2>
        <p className="text-gray-600 mb-6">{errorMessage}</p>
        <button
          onClick={onRetry}
          className="px-6 py-3 bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors"
        >
          もう一度試す
        </button>
      </div>
    </div>
  );

  const renderContent = () => {
    switch (appState) {
      case 'LOADING':
        return <LoadingScreen />;
      case 'RESULTS':
        return <ResultsScreen 
          results={thumbnailResults} 
          uploadedImage={uploadedImage}
          analysisResult={analysisResult}
          onSearchAgain={handleSearchAgain} 
        />;
      case 'ERROR':
        return <ErrorScreen 
          errorMessage={errorMessage} 
          onRetry={handleSearchAgain} 
        />;
      case 'HOME':
      default:
        return <HomeScreen 
          onImageUpload={handleImageUpload} 
          youtubeApiKey={youtubeApiKey}
          onApiKeyChange={setYoutubeApiKey}
        />;
    }
  };

  return (
    <main className="min-h-screen flex flex-col items-center justify-center transition-all duration-500 overflow-y-auto">
      <div className="w-full h-screen">
        {renderContent()}
      </div>
    </main>
  );
};

const rootElement = document.getElementById('root');
const root = createRoot(rootElement);
root.render(<App />);
